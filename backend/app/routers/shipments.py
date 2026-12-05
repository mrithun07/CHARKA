"""Farmer shipment CRUD, compatibility discovery, cost estimates, and shared trip confirmation."""
import datetime as dt
import json
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Location, Notification, Shipment, Trip, User, Vehicle
from ..optimiser import (
    ACTIVE_TRIP_STATUSES,
    are_cargos_compatible,
    get_location_coords,
    get_pricing_config,
    infer_cargo_category,
    solve_route_ortools,
)
from ..pricing import (
    PRICING_DISCLAIMER,
    calculate_outbound_pricing,
    calculate_traditional_farmer_cost,
    compute_transporter_settlement,
)
from ..routing import compute_route_geometry, estimated_road_km
from ..schemas import ShipmentConfirmIn, ShipmentCreate
from ..serializers import serialize_shipment

router = APIRouter(prefix="/api", tags=["shipments"])


def _find_or_create_farmer(db: Session, name: str, village: str) -> User:
    clean = name.strip()
    user = (
        db.query(User)
        .filter(User.role == "farmer", User.name.ilike(clean))
        .first()
    )
    if not user:
        user = User(
            name=clean,
            role="farmer",
            phone="+91 98422 00000",
            location_name=village,
            organization="Independent Farmer",
        )
        db.add(user)
        db.flush()
    return user


@router.get("/shipments")
def list_shipments(
    farmer_name: Optional[str] = Query(default=None),
    include_historical: bool = Query(default=False),
    db: Session = Depends(get_db),
):
    user_map = {u.id: u for u in db.query(User).all()}
    trip_map = {t.id: t for t in db.query(Trip).all()}
    vehicle_map = {v.id: v for v in db.query(Vehicle).all()}

    q = db.query(Shipment)
    if not include_historical:
        q = q.filter(Shipment.is_historical == False)  # noqa: E712
    rows = q.order_by(Shipment.id.desc()).all()
    if farmer_name:
        target = farmer_name.strip().lower()
        rows = [s for s in rows if user_map.get(s.farmer_id) and user_map[s.farmer_id].name.lower() == target]

    return [serialize_shipment(s, user_map, trip_map, vehicle_map) for s in rows]


@router.get("/shipments/estimate")
def estimate_shipment_cost(
    pickup_location: str,
    destination_mandi: str,
    quantity_kg: float = Query(..., gt=0, le=5000),
    db: Session = Depends(get_db),
):
    loc_coords = get_location_coords(db)
    if pickup_location not in loc_coords or destination_mandi not in loc_coords:
        raise HTTPException(status_code=400, detail="Unknown pickup village or destination mandi")

    cfg = get_pricing_config(db)
    direct_km = estimated_road_km(loc_coords[pickup_location], loc_coords[destination_mandi])
    solo_cost = calculate_traditional_farmer_cost(direct_km, cfg)
    # Estimate assuming ~750 kg shared mini-truck pool on same corridor
    assumed_pool_kg = max(quantity_kg, 750.0)
    est_route_km = round(direct_km * 1.15, 1)
    est_total_trip = (cfg.base_dispatch_fee + est_route_km * cfg.default_per_km_rate) * (1 + cfg.platform_fee_pct)
    pooled_est = float(round(est_total_trip * (quantity_kg / assumed_pool_kg)))
    return {
        "direct_km": direct_km,
        "estimated_traditional_cost": solo_cost,
        "estimated_pooled_cost": pooled_est,
        "estimated_savings": max(0.0, round(solo_cost - pooled_est)),
        "formula": (
            f"Estimated pooled share = (₹{cfg.base_dispatch_fee:g} + {est_route_km} km × "
            f"₹{cfg.default_per_km_rate:g}/km + {cfg.platform_fee_pct * 100:.0f}% fee) × "
            f"({quantity_kg:g} kg / {assumed_pool_kg:g} kg)"
        ),
        "disclaimer": PRICING_DISCLAIMER,
    }


def _discover_matches_for_shipment(db: Session, target: Shipment) -> dict:
    loc_coords = get_location_coords(db)
    cfg = get_pricing_config(db)
    user_map = {u.id: u for u in db.query(User).all()}
    vehicle_map = {v.id: v for v in db.query(Vehicle).all()}
    t_date = dt.date.fromisoformat(target.pickup_date)

    # Compatible peer pending shipments
    peers = (
        db.query(Shipment)
        .filter(
            Shipment.id != target.id,
            Shipment.is_historical == False,  # noqa: E712
            Shipment.destination_mandi == target.destination_mandi,
            Shipment.status.in_(["pending", "assigned"]),
        )
        .all()
    )
    compatible_shipments = []
    for p in peers:
        p_date = dt.date.fromisoformat(p.pickup_date)
        dist = estimated_road_km(loc_coords[target.pickup_location], loc_coords[p.pickup_location])
        if abs((p_date - t_date).days) <= 1 and dist <= 35.0 and are_cargos_compatible(target.cargo_category, p.cargo_category):
            compatible_shipments.append({
                "id": p.id,
                "farmer_name": user_map[p.farmer_id].name if p.farmer_id in user_map else "Unknown",
                "crop_type": p.crop_type,
                "quantity_kg": p.quantity_kg,
                "pickup_location": p.pickup_location,
                "pickup_date": p.pickup_date,
                "status": p.status,
                "distance_from_you_km": dist,
            })

    # Active trips that still have spare capacity to accept this shipment
    active_trips = (
        db.query(Trip)
        .filter(Trip.status.in_(ACTIVE_TRIP_STATUSES), Trip.is_historical == False)  # noqa: E712
        .all()
    )
    available_shared_trips = []
    for t in active_trips:
        veh = vehicle_map.get(t.vehicle_id)
        if not veh:
            continue
        spare_kg = veh.capacity_kg - t.outbound_kg
        existing = db.query(Shipment).filter(Shipment.trip_id == t.id).all()
        if not existing:
            continue
        anchor = existing[0]
        if anchor.destination_mandi != target.destination_mandi:
            continue
        if abs((dt.date.fromisoformat(anchor.pickup_date) - t_date).days) > 1:
            continue
        if spare_kg < target.quantity_kg:
            continue
        if not all(are_cargos_compatible(e.cargo_category, target.cargo_category) for e in existing):
            continue

        # Preview recalculated cost if farmer joins this trip
        new_total_kg = t.outbound_kg + target.quantity_kg
        pickups = list(dict.fromkeys([e.pickup_location for e in existing] + [target.pickup_location]))
        waypoints, _ = solve_route_ortools(veh.current_location, pickups, target.destination_mandi, loc_coords)
        geom = compute_route_geometry(waypoints, loc_coords, offset_sign=1, try_osrm=False)
        est_trip_charge = float(round((cfg.base_dispatch_fee + geom["distance_km"] * veh.rate_per_km) * (1 + cfg.platform_fee_pct)))
        est_farmer_share = float(round(est_trip_charge * (target.quantity_kg / new_total_kg)))
        available_shared_trips.append({
            "trip_id": t.id,
            "trip_code": t.trip_code,
            "vehicle_registration": veh.registration,
            "vehicle_type": veh.vehicle_type,
            "transporter_name": user_map[veh.owner_id].name if veh.owner_id in user_map else "Unknown",
            "current_load_kg": t.outbound_kg,
            "vehicle_capacity_kg": veh.capacity_kg,
            "spare_capacity_kg": spare_kg,
            "projected_utilisation_pct": round((new_total_kg / veh.capacity_kg) * 100.0, 1),
            "route_waypoints": waypoints,
            "projected_farmer_cost": est_farmer_share,
            "projected_savings": max(0.0, round(target.traditional_cost - est_farmer_share)),
        })

    return {
        "compatible_shipments": compatible_shipments,
        "available_shared_trips": available_shared_trips,
    }


@router.post("/shipments", status_code=201)
def create_shipment(body: ShipmentCreate, db: Session = Depends(get_db)):
    """Save farmer shipment, find compatible shipments & active shared trips, and calculate estimates."""
    loc_coords = get_location_coords(db)
    if body.village not in loc_coords:
        raise HTTPException(status_code=400, detail=f"Unknown village: {body.village}")
    if body.destination_mandi not in loc_coords:
        raise HTTPException(status_code=400, detail=f"Unknown destination mandi: {body.destination_mandi}")
    try:
        dt.date.fromisoformat(body.pickup_date)
    except ValueError:
        raise HTTPException(status_code=400, detail="pickup_date must be YYYY-MM-DD")

    cfg = get_pricing_config(db)
    farmer = _find_or_create_farmer(db, body.farmer_name, body.village)
    direct_km = estimated_road_km(loc_coords[body.village], loc_coords[body.destination_mandi])
    trad_cost = calculate_traditional_farmer_cost(direct_km, cfg)

    shipment = Shipment(
        farmer_id=farmer.id,
        crop_type=body.crop_type.strip(),
        cargo_category=infer_cargo_category(body.crop_type.strip()),
        quantity_kg=body.quantity_kg,
        pickup_location=body.village,
        destination_mandi=body.destination_mandi,
        pickup_date=body.pickup_date,
        preferred_time=body.preferred_time,
        delivery_deadline=body.pickup_date,
        status="pending",
        traditional_cost=trad_cost,
        is_historical=False,
    )
    db.add(shipment)
    db.add(Notification(
        target_role="all",
        severity="info",
        title="New Farmer Shipment Registered",
        message=f"{farmer.name} booked {body.quantity_kg:g} kg {body.crop_type} from {body.village} to {body.destination_mandi}.",
    ))
    db.commit()
    db.refresh(shipment)

    user_map = {u.id: u for u in db.query(User).all()}
    trip_map = {t.id: t for t in db.query(Trip).all()}
    vehicle_map = {v.id: v for v in db.query(Vehicle).all()}
    matches = _discover_matches_for_shipment(db, shipment)

    est_pool_kg = shipment.quantity_kg + sum(p["quantity_kg"] for p in matches["compatible_shipments"])
    est_route_km = round(direct_km * (1.15 if matches["compatible_shipments"] else 1.0), 1)
    est_total = (cfg.base_dispatch_fee + est_route_km * cfg.default_per_km_rate) * (1 + cfg.platform_fee_pct)
    est_pooled_cost = float(round(est_total * (shipment.quantity_kg / max(1.0, est_pool_kg))))

    return {
        "shipment": serialize_shipment(shipment, user_map, trip_map, vehicle_map),
        "estimated_cost": {
            "direct_km": direct_km,
            "estimated_traditional_cost": trad_cost,
            "estimated_pooled_cost": est_pooled_cost,
            "estimated_savings": max(0.0, round(trad_cost - est_pooled_cost)),
            "disclaimer": PRICING_DISCLAIMER,
        },
        **matches,
    }


@router.post("/shipments/{shipment_id}/confirm")
def confirm_shared_booking(shipment_id: int, body: ShipmentConfirmIn, db: Session = Depends(get_db)):
    """Attach shipment to an active shared trip with spare capacity, or confirm in pooling queue."""
    shipment = db.get(Shipment, shipment_id)
    if not shipment:
        raise HTTPException(status_code=404, detail="Shipment not found")

    if body.trip_id is None:
        return {
            "status": "queued_for_optimisation",
            "message": "Shipment confirmed in CHAKRA pooling queue. Run CHAKRA Optimisation to assign vehicle.",
            "shipment_id": shipment.id,
        }

    trip = db.get(Trip, body.trip_id)
    if not trip or trip.status not in ACTIVE_TRIP_STATUSES:
        raise HTTPException(status_code=400, detail="Selected shared trip is not active")

    veh = db.get(Vehicle, trip.vehicle_id)
    if not veh or (trip.outbound_kg + shipment.quantity_kg) > veh.capacity_kg:
        raise HTTPException(status_code=400, detail="Insufficient remaining capacity on selected vehicle")

    loc_coords = get_location_coords(db)
    cfg = get_pricing_config(db)
    existing = db.query(Shipment).filter(Shipment.trip_id == trip.id).all()
    if shipment not in existing:
        existing.append(shipment)

    pickups = list(dict.fromkeys(s.pickup_location for s in existing))
    waypoints, _ = solve_route_ortools(veh.current_location, pickups, existing[0].destination_mandi, loc_coords)
    out_geom = compute_route_geometry(waypoints, loc_coords, offset_sign=1, try_osrm=True)

    ship_payload = [
        {
            "id": s.id,
            "quantity_kg": s.quantity_kg,
            "direct_km": estimated_road_km(loc_coords[s.pickup_location], loc_coords[s.destination_mandi]),
        }
        for s in existing
    ]
    out_pricing = calculate_outbound_pricing(out_geom["distance_km"], veh.rate_per_km, ship_payload, cfg)
    alloc_by_id = {a["shipment_id"]: a for a in out_pricing["allocations"]}
    total_kg = sum(s.quantity_kg for s in existing)

    trip.outbound_kg = total_kg
    trip.outbound_km = out_geom["distance_km"]
    trip.outbound_utilisation_pct = round((total_kg / veh.capacity_kg) * 100.0, 1)
    trip.outbound_charge = out_pricing["total_outbound_charge"]
    trip.traditional_outbound_estimate = sum(a["traditional_cost"] for a in out_pricing["allocations"])
    trip.outbound_route_json = json.dumps(out_geom["waypoints"])
    trip.outbound_polyline_json = json.dumps(out_geom["polyline"])
    trip.routing_source = out_geom["routing_source"]
    trip.routing_note = out_geom["routing_note"]

    settlement = compute_transporter_settlement(trip.outbound_charge, trip.return_charge, cfg)
    trip.transporter_gross_earnings = settlement["gross_earnings"]
    trip.platform_fee = settlement["platform_fee"]
    trip.transporter_net_earnings = settlement["net_earnings"]

    for s in existing:
        al = alloc_by_id[s.id]
        s.status = "assigned"
        s.trip_id = trip.id
        s.share_pct = al["share_pct"]
        s.chakra_cost = al["chakra_cost"]
        s.traditional_cost = al["traditional_cost"]
        s.savings_amount = al["savings_amount"]

    db.add(Notification(
        target_role="all",
        severity="success",
        title="Farmer Joined Shared Trip",
        message=f"{shipment.quantity_kg:g} kg {shipment.crop_type} joined {trip.trip_code} ({veh.registration}). Utilisation now {trip.outbound_utilisation_pct:g}%.",
    ))
    db.commit()

    user_map = {u.id: u for u in db.query(User).all()}
    trip_map = {t.id: t for t in db.query(Trip).all()}
    vehicle_map = {v.id: v for v in db.query(Vehicle).all()}
    return {
        "status": "joined_shared_trip",
        "trip_id": trip.id,
        "trip_code": trip.trip_code,
        "shipment": serialize_shipment(shipment, user_map, trip_map, vehicle_map),
    }
