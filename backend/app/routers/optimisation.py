"""Optimisation execution, explainability results, demo reset, and cancellation recovery endpoints."""
import json
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import OptimisationRun
from ..optimiser import recover_cancelled_vehicle, run_chakra_optimisation
from ..schemas import CancellationSimulateIn
from ..seed import reset_demo_database
from ..serializers import build_dashboard_payload

router = APIRouter(prefix="/api", tags=["optimisation"])


@router.post("/optimisation/run")
def execute_optimisation(db: Session = Depends(get_db)):
    """Trigger the real Python + OR-Tools CHAKRA optimisation pipeline."""
    try:
        result = run_chakra_optimisation(db, try_osrm=True)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {
        **result,
        "dashboard": build_dashboard_payload(db),
    }


@router.get("/optimisation/results")
def get_latest_optimisation_results(db: Session = Depends(get_db)):
    """Retrieve the latest persisted optimisation run and step-by-step explainability."""
    latest = db.query(OptimisationRun).order_by(OptimisationRun.id.desc()).first()
    if not latest:
        return {"has_run": False, "steps": [], "summary": {}}
    return {
        "has_run": True,
        "id": latest.id,
        "run_type": latest.run_type,
        "status": latest.status,
        "steps": json.loads(latest.steps_json or "[]"),
        "summary": json.loads(latest.summary_json or "{}"),
        "created_at": latest.created_at.isoformat() if latest.created_at else None,
    }


@router.post("/optimisation/reset")
def reset_demo(db: Session = Depends(get_db)):
    """Reset SQLite database back to exact repeatable hackathon demo scenario."""
    reset_demo_database(db)
    from ..database import SessionLocal
    fresh = SessionLocal()
    try:
        return {
            "status": "reset",
            "message": "Demonstration data reset to clean pre-optimisation state.",
            "dashboard": build_dashboard_payload(fresh),
        }
    finally:
        fresh.close()


@router.post("/cancellation/simulate")
def simulate_cancellation(body: CancellationSimulateIn, db: Session = Depends(get_db)):
    """Mark assigned vehicle unavailable and recover affected farmer & business bookings."""
    try:
        recovery = recover_cancelled_vehicle(
            db,
            trip_id=body.trip_id,
            vehicle_id=body.vehicle_id,
            reason=body.reason,
            try_osrm=True,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    return {
        "recovery": recovery,
        "dashboard": build_dashboard_payload(db),
    }
