"""Fleet management, transporter marketplace, and trip acceptance/rejection endpoints."""
import json
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import BusinessCargo, Notification, Shipment, Trip, User, Vehicle
from ..optimiser import (
    ACTIVE_TRIP_STATUSES,
    get_location_coords,
    get_pricing_config,
    match_return_cargo_for_trip,
    pool_pending_shipments,
    recover_cancelled_vehicle,
    score_and_select_vehicle,
    solve_route_ortools,
)
from ..pricing import calculate_outbound_pricing, calculate_return_pricing, compute_transporter_settlement
from ..routing import compute_route_geometry, estimated_road_km
from ..schemas import VehicleCreate, VehicleUpdate
from ..serializers import serialize_business_cargo, serialize_trip, serialize_vehicle

router = APIRouter(prefix="/api", tags=["vehicles"])


class AcceptLoadGroupIn(BaseModel):
    vehicle_id: int
    shipment_ids: List[int]


def _find_or_create_transporter(db: Session, name: str, location: str) -> User:
    clean = name.strip()
    user = db.query(User).filter(User.role == "transporter", User.name.ilike(clean)).first()
    if not user:
        user = User(
            name=clean,
            role="transporter",
            phone="+91 98422 40000",
            location_name=location,
            organization=clean,
        )
        db.add(user)
        db.flush()
    return user


@router.get("/vehicles")
def list_vehicles(transporter_name: Optional[str] = Query(default=None), db: Session = Depends(get_db)):
    user_map = {u.id: u for u in db.query(User).all()}
    active_ids = {
        t.vehicle_id
        for t in db.query(Trip).filter(Trip.status.in_(ACTIVE_TRIP_STATUSES), Trip.is_historical == False).all()  # noqa: E712
    }
    rows = db.query(Vehicle).order_by(Vehicle.id.asc()).all()
    if transporter_name:
        target = transporter_name.strip().lower()
        rows = [v for v in rows if user_map.get(v.owner_id) and user_map[v.owner_id].name.lower() == target]
    return [serialize_vehicle(v, user_map, active_ids) for v in rows]


@router.post("/vehicles", status_code=201)
def create_vehicle(body: VehicleCreate, db: Session = Depends(get_db)):
    loc_coords = get_location_coords(db)
    if body.current_location not in loc_coords:
        raise HTTPException(status_code=400, detail=f"Unknown location: {body.current_location}")
    home_loc = body.home_location or body.current_location
    if home_loc not in loc_coords:
        raise HTTPException(status_code=400, detail=f"Unknown home location: {home_loc}")

    reg_clean = body.registration.strip().upper()
    if db.query(Vehicle).filter(Vehicle.registration == reg_clean).first():
        raise HTTPException(status_code=409, detail=f"Vehicle {reg_clean} already exists")

    owner = _find_or_create_transporter(db, body.transporter_name, body.current_location)
    v = Vehicle(
        owner_id=owner.id,
        registration=reg_clean,
        vehicle_type=body.vehicle_type,
        capacity_kg=body.capacity_kg,
        current_location=body.current_location,
        home_location=home_loc,
        rate_per_km=body.rate_per_km,
        is_available=body.is_available,
        status_note="Available for dispatch" if body.is_available else "Marked unavailable",
    )
    db.add(v)
    db.add(Notification(
        target_role="all",
        severity="info",
        title="New Vehicle Added to Fleet",
        message=f"{owner.name} registered {reg_clean} ({body.vehicle_type}, {body.capacity_kg:g} kg) at {body.current_location}.",
    ))
    db.commit()
    db.refresh(v)

    user_map = {u.id: u for u in db.query(User).all()}
    return serialize_vehicle(v, user_map, set())


@router.put("/vehicles/{vehicle_id}")
def update_vehicle(vehicle_id: int, body: VehicleUpdate, db: Session = Depends(get_db)):
    v = db.get(Vehicle, vehicle_id)
    if not v:
        raise HTTPException(status_code=404, detail="Vehicle not found")

    loc_coords = get_location_coords(db)
    if body.current_location and body.current_location not in loc_coords:
        raise HTTPException(status_code=400, detail=f"Unknown location: {body.current_location}")
    if body.home_location and body.home_location not in loc_coords:
        raise HTTPException(status_code=400, detail=f"Unknown home location: {body.home_location}")

    data = body.model_dump(exclude_unset=True)
    for k, val in data.items():
        setattr(v, k, val)
    if "is_available" in data and "status_note" not in data:
        v.status_note = "Ready for dispatch" if v.is_available else "Paused by transporter"

    db.commit()
    db.refresh(v)
    user_map = {u.id: u for u in db.query(User).all()}
    active_ids = {
        t.vehicle_id
        for t in db.query(Trip).filter(Trip.status.in_(ACTIVE_TRIP_STATUSES), Trip.is_historical == False).all()  # noqa: E712
    }
    return serialize_vehicle(v, user_map, active_ids)


@router.get("/trips")
def list_trips(include_historical: bool = Query(default=False), db: Session = Depends(get_db)):
    user_map = {u.id: u for u in db.query(User).all()}
    vehicle_map = {v.id: v for v in db.query(Vehicle).all()}
    q = db.query(Trip)
    if not include_historical:
        q = q.filter(Trip.is_historical == False)  # noqa: E712
    trips = q.order_by(Trip.id.desc()).all()

    shipments_by_trip = {}
    for s in db.query(Shipment).filter(Shipment.trip_id.isnot(None)).all():
        shipments_by_trip.setdefault(s.trip_id, []).append(s)

    returns_by_trip = {}
    for bc in db.query(BusinessCargo).filter(BusinessCargo.trip_id.isnot(None)).all():
        returns_by_trip.setdefault(bc.trip_id, []).append(bc)

    return [serialize_trip(t, user_map, vehicle_map, shipments_by_trip, returns_by_trip) for t in trips]


@router.get("/transporter/loads")
def get_transporter_marketplace(db: Session = Depends(get_db)):
    """Return compatible pending shipment groups, return cargo marketplace, and assigned trips."""
    loc_coords = get_location_coords(db)
    cfg = get_pricing_config(db)
    user_map = {u.id: u for u in db.query(User).all()}
    vehicle_map = {v.id: v for v in db.query(Vehicle).all()}
    trip_map = {t.id: t for t in db.query(Trip).all()}

    pending_ships = (
        db.query(Shipment)
        .filter(Shipment.status.in_(["pending", "recovery_failed"]), Shipment.is_historical == False)  # noqa: E712
        .all()
    )
    groups = pool_pending_shipments(pending_ships, loc_coords)
    available_load_groups = []
    for idx, g in enumerate(groups, start=1):
        total_kg = sum(s.quantity_kg for s in g)
        pickups = list(dict.fromkeys(s.pickup_location for s in g))
        mandi = g[0].destination_mandi
        route_pts = pickups + [mandi]
        dist_km = round(sum(estimated_road_km(loc_coords[a], loc_coords[b]) for a, b in zip(route_pts, route_pts[1:])), 1)
        est_earnings = float(round((cfg.base_dispatch_fee + dist_km * cfg.default_per_km_rate) * (1 + cfg.platform_fee_pct)))
        available_load_groups.append({
            "group_id": idx,
            "shipment_ids": [s.id for s in g],
            "pickup_locations": pickups,
            "destination_mandi": mandi,
            "total_cargo_kg": total_kg,
            "shipment_count": len(g),
            "crops": list(dict.fromkeys(s.crop_type for s in g)),
            "distance_km": dist_km,
            "estimated_earnings": est_earnings,
            "pickup_date": g[0].pickup_date,
        })

    pending_returns = (
        db.query(BusinessCargo)
        .filter(BusinessCargo.status.in_(["pending", "recovery_failed"]), BusinessCargo.is_historical == False)  # noqa: E712
        .all()
    )
    return_marketplace = []
    for bc in pending_returns:
        direct_km = estimated_road_km(loc_coords[bc.pickup_location], loc_coords[bc.delivery_location])
        est_ret = calculate_return_pricing(direct_km, direct_km, bc.quantity_kg, cfg.default_per_km_rate, cfg)
        item = serialize_business_cargo(bc, user_map, trip_map, vehicle_map)
        item["distance_km"] = direct_km
        item["estimated_return_earnings"] = est_ret["return_charge"]
        return_marketplace.append(item)

    return {
        "available_load_groups": available_load_groups,
        "return_cargo_marketplace": return_marketplace,
    }


@router.post("/transporter/loads/accept")
def accept_load_group(body: AcceptLoadGroupIn, db: Session = Depends(get_db)):
    """Allow a transporter to manually accept a compatible pending load group onto one of their available vehicles."""
    veh = db.get(Vehicle, body.vehicle_id)
    if not veh or not veh.is_available:
        raise HTTPException(status_code=400, detail="Selected vehicle is not available")
    busy = db.query(Trip).filter(Trip.vehicle_id == veh.id, Trip.status.in_(ACTIVE_TRIP_STATUSES), Trip.is_historical == False).first()  # noqa: E712
    if busy:
        raise HTTPException(status_code=400, detail=f"{veh.registration} is already assigned to {busy.trip_code}")

    ships = db.query(Shipment).filter(Shipment.id.in_(body.shipment_ids), Shipment.status.in_(["pending", "recovery_failed"])).all()
    if not ships:
        raise HTTPException(status_code=400, detail="No pending shipments matched selection")

    total_kg = sum(s.quantity_kg for s in ships)
    if total_kg > veh.capacity_kg:
        raise HTTPException(status_code=400, detail=f"Load {total_kg:g} kg exceeds {veh.registration} capacity ({veh.capacity_kg:g} kg)")

    loc_coords = get_location_coords(db)
    cfg = get_pricing_config(db)
    pickups = list(dict.fromkeys(s.pickup_location for s in ships))
    mandi = ships[0].destination_mandi
    waypoints, solver = solve_route_ortools(veh.current_location, pickups, mandi, loc_coords)
    out_geom = compute_route_geometry(waypoints, loc_coords, offset_sign=1, try_osrm=True)
    ship_payload = [
        {"id": s.id, "quantity_kg": s.quantity_kg, "direct_km": estimated_road_km(loc_coords[s.pickup_location], loc_coords[s.destination_mandi])}
        for s in ships
    ]
    out_pricing = calculate_outbound_pricing(out_geom["distance_km"], veh.rate_per_km, ship_payload, cfg)
    settlement = compute_transporter_settlement(out_pricing["total_outbound_charge"], 0.0, cfg)

    import datetime as dt
    trip_code = f"CHK-{dt.date.today().strftime('%y%m')}-{db.query(Trip).count() + 1:03d}"
    trip = Trip(
        trip_code=trip_code,
        vehicle_id=veh.id,
        trip_date=ships[0].pickup_date,
        status="accepted",
        is_historical=False,
        outbound_kg=total_kg,
        outbound_km=out_geom["distance_km"],
        outbound_utilisation_pct=round((total_kg / veh.capacity_kg) * 100.0, 1),
        outbound_charge=out_pricing["total_outbound_charge"],
        traditional_outbound_estimate=sum(a["traditional_cost"] for a in out_pricing["allocations"]),
        transporter_gross_earnings=settlement["gross_earnings"],
        platform_fee=settlement["platform_fee"],
        transporter_net_earnings=settlement["net_earnings"],
        outbound_route_json=json.dumps(out_geom["waypoints"]),
        outbound_polyline_json=json.dumps(out_geom["polyline"]),
        routing_source=out_geom["routing_source"],
        routing_note=out_geom["routing_note"],
        explanation_json=json.dumps({"solver": solver, "accepted_by_transporter": True}),
    )
    db.add(trip)
    db.flush()

    alloc_map = {a["shipment_id"]: a for a in out_pricing["allocations"]}
    for s in ships:
        al = alloc_map[s.id]
        s.status = "accepted"
        s.trip_id = trip.id
        s.share_pct = al["share_pct"]
        s.chakra_cost = al["chakra_cost"]
        s.traditional_cost = al["traditional_cost"]
        s.savings_amount = al["savings_amount"]

    match_return_cargo_for_trip(db, trip, veh, loc_coords, cfg, try_osrm=True)
    db.add(Notification(
        target_role="all",
        severity="success",
        title="Load Accepted by Transporter",
        message=f"{veh.registration} accepted {total_kg:g} kg outbound load ({trip.trip_code}).",
    ))
    db.commit()
    return {"status": "accepted", "trip_id": trip.id, "trip_code": trip.trip_code}


@router.post("/trips/{trip_id}/accept")
def accept_trip(trip_id: int, db: Session = Depends(get_db)):
    trip = db.get(Trip, trip_id)
    if not trip or trip.status not in ACTIVE_TRIP_STATUSES:
        raise HTTPException(status_code=404, detail="Active trip not found")
    trip.status = "accepted"
    for s in db.query(Shipment).filter(Shipment.trip_id == trip.id).all():
        s.status = "accepted"
    for bc in db.query(BusinessCargo).filter(BusinessCargo.trip_id == trip.id).all():
        bc.status = "booked"
    veh = db.get(Vehicle, trip.vehicle_id)
    db.add(Notification(
        target_role="all",
        severity="success",
        title="Trip Confirmed by Transporter",
        message=f"{veh.registration if veh else 'Vehicle'} confirmed round trip {trip.trip_code}.",
    ))
    db.commit()
    return {"status": "accepted", "trip_id": trip.id}


@router.post("/trips/{trip_id}/complete")
def complete_trip(trip_id: int, db: Session = Depends(get_db)):
    trip = db.get(Trip, trip_id)
    if not trip or trip.status not in ACTIVE_TRIP_STATUSES:
        raise HTTPException(status_code=404, detail="Active trip not found")
    trip.status = "completed"
    for s in db.query(Shipment).filter(Shipment.trip_id == trip.id).all():
        s.status = "completed"
    for bc in db.query(BusinessCargo).filter(BusinessCargo.trip_id == trip.id).all():
        bc.status = "completed"
    db.commit()
    return {"status": "completed", "trip_id": trip.id}


@router.post("/trips/{trip_id}/reject")
def reject_trip(trip_id: int, db: Session = Depends(get_db)):
    """Reject an assigned trip, automatically triggering CHAKRA cancellation recovery."""
    try:
        recovery = recover_cancelled_vehicle(
            db,
            trip_id=trip_id,
            reason="Rejected by assigned transporter",
            try_osrm=True,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {"status": "rejected", "recovery": recovery}
