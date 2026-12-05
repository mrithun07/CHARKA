"""Rural business cargo requests, returning vehicle discovery, and booking endpoints."""
import datetime as dt
import json
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import BusinessCargo, Notification, Trip, User, Vehicle
from ..optimiser import (
    ACTIVE_TRIP_STATUSES,
    get_location_coords,
    get_pricing_config,
    infer_cargo_category,
)
from ..pricing import PRICING_DISCLAIMER, calculate_return_pricing, compute_transporter_settlement
from ..routing import compute_route_geometry, estimated_road_km
from ..schemas import BookReturnVehicleIn, BusinessCargoCreate
from ..serializers import serialize_business_cargo

router = APIRouter(prefix="/api", tags=["business"])


def _find_or_create_business(db: Session, name: str, location: str) -> User:
    clean = name.strip()
    user = db.query(User).filter(User.role == "business", User.name.ilike(clean)).first()
    if not user:
        user = User(
            name=clean,
            role="business",
            phone="+91 98422 50000",
            location_name=location,
            organization=clean,
        )
        db.add(user)
        db.flush()
    return user


def _find_returning_vehicles(db: Session, pickup_loc: str, delivery_loc: str, quantity_kg: float, req_date: str):
    loc_coords = get_location_coords(db)
    cfg = get_pricing_config(db)
    user_map = {u.id: u for u in db.query(User).all()}
    vehicle_map = {v.id: v for v in db.query(Vehicle).all()}
    target_date = dt.date.fromisoformat(req_date)

    active_trips = (
        db.query(Trip)
        .filter(Trip.status.in_(ACTIVE_TRIP_STATUSES), Trip.is_historical == False)  # noqa: E712
        .all()
    )
    matches = []
    for t in active_trips:
        veh = vehicle_map.get(t.vehicle_id)
        if not veh:
            continue
        spare_return = veh.capacity_kg - t.return_kg
        if spare_return < quantity_kg:
            continue
        out_route = json.loads(t.outbound_route_json or "[]")
        if not out_route:
            continue
        mandi = out_route[-1]
        if abs((dt.date.fromisoformat(t.trip_date) - target_date).days) > 1:
            continue
        pickup_dist = estimated_road_km(loc_coords[pickup_loc], loc_coords[mandi])
        deliv_dist = estimated_road_km(loc_coords[delivery_loc], loc_coords[veh.home_location])
        if pickup_dist <= 20.0 and deliv_dist <= 40.0:
            waypoints = [mandi]
            if pickup_loc != mandi:
                waypoints.append(pickup_loc)
            waypoints.append(delivery_loc)
            if veh.home_location != delivery_loc:
                waypoints.append(veh.home_location)
            ret_km = round(sum(estimated_road_km(loc_coords[a], loc_coords[b]) for a, b in zip(waypoints, waypoints[1:])), 1)
            direct_km = estimated_road_km(loc_coords[pickup_loc], loc_coords[delivery_loc])
            pricing = calculate_return_pricing(ret_km, direct_km, quantity_kg, veh.rate_per_km, cfg)
            matches.append({
                "trip_id": t.id,
                "trip_code": t.trip_code,
                "vehicle_id": veh.id,
                "vehicle_registration": veh.registration,
                "vehicle_type": veh.vehicle_type,
                "transporter_name": user_map[veh.owner_id].name if veh.owner_id in user_map else "Unknown",
                "vehicle_capacity_kg": veh.capacity_kg,
                "spare_return_kg": spare_return,
                "arriving_at": mandi,
                "home_location": veh.home_location,
                "trip_date": t.trip_date,
                "estimated_return_km": ret_km,
                "estimated_chakra_charge": pricing["return_charge"],
                "traditional_estimate": pricing["traditional_estimate"],
                "estimated_savings": pricing["savings_amount"],
            })
    return matches


@router.get("/businesses")
def list_businesses(db: Session = Depends(get_db)):
    businesses = db.query(User).filter(User.role == "business").all()
    cargos = db.query(BusinessCargo).all()
    return [
        {
            "id": b.id,
            "name": b.name,
            "phone": b.phone,
            "location_name": b.location_name,
            "organization": b.organization,
            "total_requests": sum(1 for c in cargos if c.business_id == b.id and not c.is_historical),
            "historical_completed": sum(1 for c in cargos if c.business_id == b.id and c.is_historical),
        }
        for b in businesses
    ]


@router.get("/business/cargo")
def list_business_cargo(
    business_name: Optional[str] = Query(default=None),
    include_historical: bool = Query(default=False),
    db: Session = Depends(get_db),
):
    user_map = {u.id: u for u in db.query(User).all()}
    trip_map = {t.id: t for t in db.query(Trip).all()}
    vehicle_map = {v.id: v for v in db.query(Vehicle).all()}
    q = db.query(BusinessCargo)
    if not include_historical:
        q = q.filter(BusinessCargo.is_historical == False)  # noqa: E712
    rows = q.order_by(BusinessCargo.id.desc()).all()
    if business_name:
        target = business_name.strip().lower()
        rows = [r for r in rows if user_map.get(r.business_id) and user_map[r.business_id].name.lower() == target]
    return [serialize_business_cargo(r, user_map, trip_map, vehicle_map) for r in rows]


@router.get("/business/returning-vehicles")
def get_returning_vehicles(
    pickup_location: str = Query(default="Mandi"),
    delivery_location: str = Query(default="Rural Business"),
    quantity_kg: float = Query(default=500.0, gt=0),
    required_date: str = Query(default="2026-12-05"),
    db: Session = Depends(get_db),
):
    loc_coords = get_location_coords(db)
    if pickup_location not in loc_coords or delivery_location not in loc_coords:
        raise HTTPException(status_code=400, detail="Unknown location")
    return _find_returning_vehicles(db, pickup_location, delivery_location, quantity_kg, required_date)


@router.post("/business/cargo", status_code=201)
def create_business_cargo(body: BusinessCargoCreate, db: Session = Depends(get_db)):
    loc_coords = get_location_coords(db)
    if body.pickup_location not in loc_coords:
        raise HTTPException(status_code=400, detail=f"Unknown pickup location: {body.pickup_location}")
    if body.delivery_location not in loc_coords:
        raise HTTPException(status_code=400, detail=f"Unknown delivery location: {body.delivery_location}")
    try:
        dt.date.fromisoformat(body.required_date)
    except ValueError:
        raise HTTPException(status_code=400, detail="required_date must be YYYY-MM-DD")

    cfg = get_pricing_config(db)
    biz = _find_or_create_business(db, body.business_name, body.delivery_location)
    direct_km = estimated_road_km(loc_coords[body.pickup_location], loc_coords[body.delivery_location])
    pricing = calculate_return_pricing(direct_km, direct_km, body.quantity_kg, cfg.default_per_km_rate, cfg)

    bc = BusinessCargo(
        business_id=biz.id,
        cargo_type=body.cargo_type.strip(),
        cargo_category=infer_cargo_category(body.cargo_type.strip()),
        quantity_kg=body.quantity_kg,
        pickup_location=body.pickup_location,
        delivery_location=body.delivery_location,
        required_date=body.required_date,
        status="pending",
        chakra_charge=0.0,
        traditional_estimate=pricing["traditional_estimate"],
        savings_amount=0.0,
        is_historical=False,
    )
    db.add(bc)
    db.add(Notification(
        target_role="all",
        severity="info",
        title="New Return Cargo Request",
        message=f"{biz.name} requested {body.quantity_kg:g} kg {body.cargo_type} ({body.pickup_location} → {body.delivery_location}).",
    ))
    db.commit()
    db.refresh(bc)

    user_map = {u.id: u for u in db.query(User).all()}
    trip_map = {t.id: t for t in db.query(Trip).all()}
    vehicle_map = {v.id: v for v in db.query(Vehicle).all()}
    available_returning = _find_returning_vehicles(
        db, body.pickup_location, body.delivery_location, body.quantity_kg, body.required_date
    )

    return {
        "cargo": serialize_business_cargo(bc, user_map, trip_map, vehicle_map),
        "estimated_cost": {
            "direct_km": direct_km,
            "estimated_chakra_charge": pricing["return_charge"],
            "traditional_estimate": pricing["traditional_estimate"],
            "estimated_savings": pricing["savings_amount"],
            "disclaimer": PRICING_DISCLAIMER,
        },
        "available_returning_vehicles": available_returning,
    }


@router.post("/business/cargo/{cargo_id}/book")
def book_return_vehicle(cargo_id: int, body: BookReturnVehicleIn, db: Session = Depends(get_db)):
    bc = db.get(BusinessCargo, cargo_id)
    if not bc:
        raise HTTPException(status_code=404, detail="Business cargo request not found")
    trip = db.get(Trip, body.trip_id)
    if not trip or trip.status not in ACTIVE_TRIP_STATUSES:
        raise HTTPException(status_code=400, detail="Selected returning trip is not active")
    veh = db.get(Vehicle, trip.vehicle_id)
    if not veh or (trip.return_kg + bc.quantity_kg) > veh.capacity_kg:
        raise HTTPException(status_code=400, detail="Insufficient return leg capacity on selected vehicle")

    loc_coords = get_location_coords(db)
    cfg = get_pricing_config(db)
    out_route = json.loads(trip.outbound_route_json or "[]")
    mandi = out_route[-1] if out_route else bc.pickup_location

    existing_returns = db.query(BusinessCargo).filter(BusinessCargo.trip_id == trip.id).all()
    if bc not in existing_returns:
        existing_returns.append(bc)

    waypoints = [mandi]
    for item in existing_returns:
        if item.pickup_location not in waypoints:
            waypoints.append(item.pickup_location)
    for item in existing_returns:
        if item.delivery_location not in waypoints:
            waypoints.append(item.delivery_location)
    if veh.home_location not in waypoints:
        waypoints.append(veh.home_location)

    ret_geom = compute_route_geometry(waypoints, loc_coords, offset_sign=-1, try_osrm=True)
    direct_km = estimated_road_km(loc_coords[bc.pickup_location], loc_coords[bc.delivery_location])
    ret_pricing = calculate_return_pricing(ret_geom["distance_km"], direct_km, bc.quantity_kg, veh.rate_per_km, cfg)

    bc.status = "booked"
    bc.trip_id = trip.id
    bc.chakra_charge = ret_pricing["return_charge"]
    bc.traditional_estimate = ret_pricing["traditional_estimate"]
    bc.savings_amount = ret_pricing["savings_amount"]

    total_ret_kg = sum(item.quantity_kg for item in existing_returns)
    total_ret_charge = sum(item.chakra_charge for item in existing_returns)
    trip.return_kg = total_ret_kg
    trip.return_km = ret_geom["distance_km"]
    trip.return_utilisation_pct = round((total_ret_kg / veh.capacity_kg) * 100.0, 1)
    trip.return_charge = total_ret_charge
    trip.traditional_return_estimate = sum(item.traditional_estimate for item in existing_returns)
    trip.empty_km_avoided = ret_geom["distance_km"]
    trip.return_route_json = json.dumps(ret_geom["waypoints"])
    trip.return_polyline_json = json.dumps(ret_geom["polyline"])

    settlement = compute_transporter_settlement(trip.outbound_charge, trip.return_charge, cfg)
    trip.transporter_gross_earnings = settlement["gross_earnings"]
    trip.platform_fee = settlement["platform_fee"]
    trip.transporter_net_earnings = settlement["net_earnings"]

    db.add(Notification(
        target_role="all",
        severity="success",
        title="Return Vehicle Booked",
        message=f"{bc.quantity_kg:g} kg {bc.cargo_type} booked on returning {veh.registration} ({trip.trip_code}).",
    ))
    db.commit()

    user_map = {u.id: u for u in db.query(User).all()}
    trip_map = {t.id: t for t in db.query(Trip).all()}
    vehicle_map = {v.id: v for v in db.query(Vehicle).all()}
    return {
        "status": "booked",
        "cargo": serialize_business_cargo(bc, user_map, trip_map, vehicle_map),
    }
