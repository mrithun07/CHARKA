"""Dashboard, routes, locations, notifications, and pricing settings endpoints."""
import json
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Location, Notification, PricingConfig, Trip, Vehicle
from ..optimiser import ACTIVE_TRIP_STATUSES, get_pricing_config
from ..pricing import PRICING_DISCLAIMER
from ..schemas import PricingConfigUpdate
from ..serializers import build_dashboard_payload, serialize_location

router = APIRouter(prefix="/api", tags=["dashboard"])


@router.get("/dashboard")
def get_dashboard(db: Session = Depends(get_db)):
    """Main Admin Logistics Command Centre payload derived from SQLite."""
    return build_dashboard_payload(db)


@router.get("/routes")
def get_routes(db: Session = Depends(get_db)):
    """Return active and recent round-trip routes with waypoints and polylines."""
    trips = (
        db.query(Trip)
        .filter(Trip.is_historical == False)  # noqa: E712
        .order_by(Trip.id.desc())
        .all()
    )
    vehicles = {v.id: v for v in db.query(Vehicle).all()}
    return {
        "routes": [
            {
                "trip_id": t.id,
                "trip_code": t.trip_code,
                "status": t.status,
                "vehicle_registration": vehicles[t.vehicle_id].registration if t.vehicle_id in vehicles else "",
                "outbound_waypoints": json.loads(t.outbound_route_json or "[]"),
                "return_waypoints": json.loads(t.return_route_json or "[]"),
                "outbound_polyline": json.loads(t.outbound_polyline_json or "[]"),
                "return_polyline": json.loads(t.return_polyline_json or "[]"),
                "outbound_km": t.outbound_km,
                "return_km": t.return_km,
                "routing_source": t.routing_source,
                "routing_note": t.routing_note,
            }
            for t in trips
        ],
        "locations": [serialize_location(loc) for loc in db.query(Location).all()],
    }


@router.get("/locations")
def get_locations(db: Session = Depends(get_db)):
    return [serialize_location(loc) for loc in db.query(Location).all()]


@router.get("/settings/pricing")
def get_pricing_settings(db: Session = Depends(get_db)):
    cfg = get_pricing_config(db)
    return {
        "base_dispatch_fee": cfg.base_dispatch_fee,
        "default_per_km_rate": cfg.default_per_km_rate,
        "platform_fee_pct": cfg.platform_fee_pct,
        "traditional_base_fee": cfg.traditional_base_fee,
        "traditional_per_km_rate": cfg.traditional_per_km_rate,
        "return_per_km_factor": cfg.return_per_km_factor,
        "return_per_kg_fee": cfg.return_per_kg_fee,
        "disclaimer": PRICING_DISCLAIMER,
    }


@router.put("/settings/pricing")
def update_pricing_settings(body: PricingConfigUpdate, db: Session = Depends(get_db)):
    cfg = get_pricing_config(db)
    for field, value in body.model_dump().items():
        setattr(cfg, field, value)
    db.add(Notification(
        target_role="admin",
        severity="info",
        title="Pricing Configuration Updated",
        message=(
            f"Updated base dispatch ₹{cfg.base_dispatch_fee:g}, default rate ₹{cfg.default_per_km_rate:g}/km, "
            f"coordination fee {cfg.platform_fee_pct * 100:.0f}%."
        ),
    ))
    db.commit()
    db.refresh(cfg)
    return {
        "status": "updated",
        "config": {
            "base_dispatch_fee": cfg.base_dispatch_fee,
            "default_per_km_rate": cfg.default_per_km_rate,
            "platform_fee_pct": cfg.platform_fee_pct,
            "traditional_base_fee": cfg.traditional_base_fee,
            "traditional_per_km_rate": cfg.traditional_per_km_rate,
            "return_per_km_factor": cfg.return_per_km_factor,
            "return_per_kg_fee": cfg.return_per_kg_fee,
        },
    }


@router.post("/notifications/read-all")
def mark_notifications_read(db: Session = Depends(get_db)):
    db.query(Notification).filter(Notification.is_read == False).update({"is_read": True})  # noqa: E712
    db.commit()
    return {"status": "ok"}
