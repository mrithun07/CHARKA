"""Farmer, Transporter, and User directory endpoints."""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Shipment, Trip, User, Vehicle
from ..optimiser import ACTIVE_TRIP_STATUSES

router = APIRouter(prefix="/api", tags=["users"])


@router.get("/farmers")
def list_farmers(db: Session = Depends(get_db)):
    farmers = db.query(User).filter(User.role == "farmer").order_by(User.id.asc()).all()
    shipments = db.query(Shipment).all()
    results = []
    for f in farmers:
        live = [s for s in shipments if s.farmer_id == f.id and not s.is_historical]
        hist = [s for s in shipments if s.farmer_id == f.id and s.is_historical]
        results.append({
            "id": f.id,
            "name": f.name,
            "phone": f.phone,
            "location_name": f.location_name,
            "organization": f.organization,
            "active_shipments": sum(1 for s in live if s.status in ("assigned", "accepted", "in_transit")),
            "pending_shipments": sum(1 for s in live if s.status in ("pending", "recovery_failed")),
            "total_shipments": len(live) + len(hist),
            "live_shipments_count": len(live),
            "total_savings": round(sum(s.savings_amount for s in live + hist)),
            "live_savings": round(sum(s.savings_amount for s in live)),
        })
    return results


@router.get("/transporters")
def list_transporters(db: Session = Depends(get_db)):
    transporters = db.query(User).filter(User.role == "transporter").order_by(User.id.asc()).all()
    vehicles = db.query(Vehicle).all()
    trips = db.query(Trip).all()
    results = []
    for t in transporters:
        t_vehs = [v for v in vehicles if v.owner_id == t.id]
        v_ids = {v.id for v in t_vehs}
        t_trips = [tr for tr in trips if tr.vehicle_id in v_ids and tr.status != "cancelled"]
        live_trips = [tr for tr in t_trips if not tr.is_historical]
        completed_trips = [tr for tr in t_trips if tr.status == "completed"]
        active_trips = [tr for tr in live_trips if tr.status in ACTIVE_TRIP_STATUSES]

        util_vals = [tr.outbound_utilisation_pct for tr in t_trips]
        results.append({
            "id": t.id,
            "name": t.name,
            "phone": t.phone,
            "location_name": t.location_name,
            "organization": t.organization,
            "vehicle_count": len(t_vehs),
            "vehicles": [v.registration for v in t_vehs],
            "completed_trips": len(completed_trips),
            "active_trips": len(active_trips),
            "total_earnings": round(sum(tr.transporter_gross_earnings for tr in t_trips)),
            "live_earnings": round(sum(tr.transporter_gross_earnings for tr in active_trips)),
            "avg_utilisation_pct": round(sum(util_vals) / len(util_vals), 1) if util_vals else 0.0,
            "empty_km_avoided": round(sum(tr.empty_km_avoided for tr in t_trips), 1),
        })
    return results


@router.get("/users")
def list_all_users(db: Session = Depends(get_db)):
    return [
        {
            "id": u.id,
            "name": u.name,
            "role": u.role,
            "phone": u.phone,
            "location_name": u.location_name,
            "organization": u.organization,
        }
        for u in db.query(User).order_by(User.role.asc(), User.id.asc()).all()
    ]
