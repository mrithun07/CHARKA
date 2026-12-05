"""Analytics endpoint computed strictly from persisted SQLite Trip and Shipment records."""
import datetime as dt
from collections import defaultdict
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import BusinessCargo, Shipment, Trip, Vehicle
from ..optimiser import ACTIVE_TRIP_STATUSES
from ..pricing import PRICING_DISCLAIMER

router = APIRouter(prefix="/api", tags=["analytics"])


def _month_label(yyyy_mm: str) -> str:
    try:
        d = dt.date.fromisoformat(f"{yyyy_mm}-01")
        return d.strftime("%b %Y")
    except ValueError:
        return yyyy_mm


@router.get("/analytics")
def get_analytics(db: Session = Depends(get_db)):
    """Aggregate KPIs and monthly Recharts series exclusively from SQLite records."""
    valid_trips = (
        db.query(Trip)
        .filter(Trip.status.in_(list(ACTIVE_TRIP_STATUSES) + ["completed"]))
        .order_by(Trip.trip_date.asc())
        .all()
    )
    vehicles = {v.id: v for v in db.query(Vehicle).all()}
    shipments = db.query(Shipment).all()
    pooled_shipments_count = sum(1 for s in shipments if s.trip_id is not None)
    completed_trips_count = sum(1 for t in valid_trips if t.status == "completed")

    monthly = defaultdict(lambda: {
        "month_key": "",
        "month": "",
        "outbound_cargo_kg": 0.0,
        "return_cargo_kg": 0.0,
        "total_cargo_kg": 0.0,
        "farmer_savings": 0.0,
        "transporter_earnings": 0.0,
        "empty_km_avoided": 0.0,
        "util_samples": [],
        "outbound_util_samples": [],
        "return_util_samples": [],
        "trips_count": 0,
    })

    for t in valid_trips:
        mkey = t.trip_date[:7]
        bucket = monthly[mkey]
        bucket["month_key"] = mkey
        bucket["month"] = _month_label(mkey)
        bucket["outbound_cargo_kg"] += t.outbound_kg
        bucket["return_cargo_kg"] += t.return_kg
        bucket["total_cargo_kg"] += (t.outbound_kg + t.return_kg)
        bucket["farmer_savings"] += max(0.0, t.traditional_outbound_estimate - t.outbound_charge)
        bucket["transporter_earnings"] += t.transporter_gross_earnings
        bucket["empty_km_avoided"] += t.empty_km_avoided
        bucket["trips_count"] += 1

        veh = vehicles.get(t.vehicle_id)
        if veh and veh.capacity_kg > 0:
            out_u = (t.outbound_kg / veh.capacity_kg) * 100.0
            ret_u = (t.return_kg / veh.capacity_kg) * 100.0
            avg_u = (out_u + ret_u) / 2.0
            bucket["outbound_util_samples"].append(out_u)
            bucket["return_util_samples"].append(ret_u)
            bucket["util_samples"].append(avg_u)

    monthly_series = []
    for mkey in sorted(monthly.keys()):
        b = monthly[mkey]
        avg_util = round(sum(b["util_samples"]) / len(b["util_samples"]), 1) if b["util_samples"] else 0.0
        out_util = round(sum(b["outbound_util_samples"]) / len(b["outbound_util_samples"]), 1) if b["outbound_util_samples"] else 0.0
        ret_util = round(sum(b["return_util_samples"]) / len(b["return_util_samples"]), 1) if b["return_util_samples"] else 0.0
        monthly_series.append({
            "month_key": mkey,
            "month": b["month"],
            "outbound_cargo_kg": round(b["outbound_cargo_kg"], 1),
            "return_cargo_kg": round(b["return_cargo_kg"], 1),
            "total_cargo_kg": round(b["total_cargo_kg"], 1),
            "farmer_savings": round(b["farmer_savings"]),
            "transporter_earnings": round(b["transporter_earnings"]),
            "empty_km_avoided": round(b["empty_km_avoided"], 1),
            "vehicle_utilisation_pct": avg_util,
            "outbound_utilisation_pct": out_util,
            "return_utilisation_pct": ret_util,
            "trips_count": b["trips_count"],
        })

    # Per-vehicle utilisation breakdown across valid trips
    veh_stats = defaultdict(lambda: {"registration": "", "outbound_pct": [], "return_pct": [], "earnings": 0.0, "trips": 0})
    for t in valid_trips:
        veh = vehicles.get(t.vehicle_id)
        if not veh:
            continue
        vs = veh_stats[veh.id]
        vs["registration"] = veh.registration
        vs["outbound_pct"].append(t.outbound_utilisation_pct)
        vs["return_pct"].append(t.return_utilisation_pct)
        vs["earnings"] += t.transporter_gross_earnings
        vs["trips"] += 1

    vehicle_utilisation = [
        {
            "registration": vs["registration"],
            "outbound_utilisation_pct": round(sum(vs["outbound_pct"]) / len(vs["outbound_pct"]), 1),
            "return_utilisation_pct": round(sum(vs["return_pct"]) / len(vs["return_pct"]), 1),
            "earnings": round(vs["earnings"]),
            "trips": vs["trips"],
        }
        for vs in veh_stats.values()
    ]

    total_farmer_savings = sum(m["farmer_savings"] for m in monthly_series)
    total_transporter_earnings = sum(m["transporter_earnings"] for m in monthly_series)
    total_cargo_kg = sum(m["total_cargo_kg"] for m in monthly_series)
    total_empty_km_avoided = round(sum(m["empty_km_avoided"] for m in monthly_series), 1)
    avg_round_trip_util = (
        round(sum(m["vehicle_utilisation_pct"] for m in monthly_series) / len(monthly_series), 1)
        if monthly_series
        else 0.0
    )
    avg_outbound_util = (
        round(sum(m["outbound_utilisation_pct"] for m in monthly_series) / len(monthly_series), 1)
        if monthly_series
        else 0.0
    )
    avg_return_util = (
        round(sum(m["return_utilisation_pct"] for m in monthly_series) / len(monthly_series), 1)
        if monthly_series
        else 0.0
    )

    return {
        "summary": {
            "total_farmer_savings": round(total_farmer_savings),
            "total_transporter_earnings": round(total_transporter_earnings),
            "total_cargo_kg": round(total_cargo_kg, 1),
            "avg_vehicle_utilisation_pct": avg_round_trip_util,
            "avg_outbound_utilisation_pct": avg_outbound_util,
            "avg_return_utilisation_pct": avg_return_util,
            "empty_km_avoided": total_empty_km_avoided,
            "pooled_shipments_count": pooled_shipments_count,
            "completed_trips_count": completed_trips_count,
            "total_valid_trips": len(valid_trips),
        },
        "monthly_series": monthly_series,
        "vehicle_utilisation": vehicle_utilisation,
        "disclaimer": PRICING_DISCLAIMER,
    }
