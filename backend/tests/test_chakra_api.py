"""Comprehensive integration tests for CHAKRA backend API & optimisation engine."""
import os
import sys
import pytest
from fastapi.testclient import TestClient

# Force offline fallback during fast deterministic unit/integration tests
os.environ["ENABLE_OSRM_ROUTING"] = "false"
os.environ["DATABASE_URL"] = "sqlite:///./test_chakra.db"

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c
    if os.path.exists("test_chakra.db"):
        os.remove("test_chakra.db")


def test_seed_state_and_reset(client):
    r = client.post("/api/optimisation/reset")
    assert r.status_code == 200
    dash = r.json()["dashboard"]
    assert dash["kpis"]["pooled_cargo_kg"] == 0.0
    assert dash["kpis"]["pending_cargo_kg"] == 750.0
    assert len(dash["pooling_rows"]) == 3
    names = [row["farmer_name"] for row in dash["pooling_rows"]]
    assert names == ["Ravi", "Selvam", "Muthu"]
    regs = [v["registration"] for v in dash["vehicles"]]
    assert "TN 37 AB 4821" in regs


def test_run_optimisation_demo_scenario(client):
    client.post("/api/optimisation/reset")
    r = client.post("/api/optimisation/run")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "success"
    assert len(body["steps"]) == 8

    dash = body["dashboard"]
    kpis = dash["kpis"]
    assert kpis["pooled_cargo_kg"] == 750.0
    assert kpis["vehicle_utilisation_pct"] == 75.0
    assert kpis["return_cargo_kg"] == 500.0
    assert kpis["farmer_savings"] > 0

    vs = dash["vehicle_status"]
    assert vs["registration"] == "TN 37 AB 4821"
    assert vs["capacity_kg"] == 1000.0
    assert vs["assigned_cargo_kg"] == 750.0
    assert vs["utilisation_pct"] == 75.0
    assert vs["return_cargo_kg"] == 500.0

    # Verify proportional cost sum strictly equals outbound_charge
    rows = dash["pooling_rows"]
    assert all(row["status"] == "assigned" for row in rows)
    total_farmer_chakra = sum(row["chakra_cost"] for row in rows)
    assert total_farmer_chakra == dash["active_trip"]["outbound_charge"]
    assert dash["pooling_totals"]["total_kg"] == 750.0
    assert round(dash["pooling_totals"]["total_share_pct"]) == 100


def test_analytics_uses_real_database_data(client):
    r = client.get("/api/analytics")
    assert r.status_code == 200
    data = r.json()
    assert len(data["monthly_series"]) >= 6  # Jul-Dec 2026
    dec = [m for m in data["monthly_series"] if m["month_key"] == "2026-12"]
    assert len(dec) == 1
    assert dec[0]["outbound_cargo_kg"] == 750.0
    assert dec[0]["return_cargo_kg"] == 500.0


def test_farmer_booking_and_joining_shared_trip(client):
    client.post("/api/optimisation/reset")
    client.post("/api/optimisation/run")

    # Book a new 150 kg shipment from Village B to Mandi on same day -> fits in 250 kg spare of TN 37 AB 4821
    r = client.post("/api/shipments", json={
        "farmer_name": "Anand",
        "village": "Village B",
        "crop_type": "Tomatoes",
        "quantity_kg": 150,
        "pickup_date": "2026-12-05",
        "destination_mandi": "Mandi",
        "preferred_time": "06:30 AM - 08:00 AM",
    })
    assert r.status_code == 201
    res = r.json()
    assert len(res["compatible_shipments"]) == 3
    assert len(res["available_shared_trips"]) >= 1
    trip_id = res["available_shared_trips"][0]["trip_id"]
    ship_id = res["shipment"]["id"]

    rc = client.post(f"/api/shipments/{ship_id}/confirm", json={"trip_id": trip_id})
    assert rc.status_code == 200
    assert rc.json()["status"] == "joined_shared_trip"

    dash = client.get("/api/dashboard").json()
    assert dash["kpis"]["pooled_cargo_kg"] == 900.0
    assert dash["kpis"]["vehicle_utilisation_pct"] == 90.0


def test_transporter_and_business_portals(client):
    client.post("/api/optimisation/reset")
    client.post("/api/optimisation/run")

    # Transporter creates vehicle & edits it
    rv = client.post("/api/vehicles", json={
        "transporter_name": "Murugan Logistics",
        "registration": "TN 37 ZZ 1111",
        "vehicle_type": "Mini truck",
        "capacity_kg": 1100,
        "current_location": "Village B",
        "rate_per_km": 18,
    })
    assert rv.status_code == 201
    vid = rv.json()["id"]
    ru = client.put(f"/api/vehicles/{vid}", json={"capacity_kg": 1250, "is_available": False})
    assert ru.status_code == 200
    assert ru.json()["capacity_kg"] == 1250
    assert ru.json()["is_available"] is False

    # Business requests additional 200 kg Seeds and books onto returning TN 37 AB 4821 (500 kg spare return capacity)
    rb = client.post("/api/business/cargo", json={
        "business_name": "GreenGrow Agro",
        "cargo_type": "Seeds",
        "quantity_kg": 200,
        "pickup_location": "Mandi",
        "delivery_location": "Rural Business",
        "required_date": "2026-12-05",
    })
    assert rb.status_code == 201
    cargo_id = rb.json()["cargo"]["id"]
    ret_vehs = rb.json()["available_returning_vehicles"]
    assert len(ret_vehs) >= 1
    trip_id = ret_vehs[0]["trip_id"]

    rbook = client.post(f"/api/business/cargo/{cargo_id}/book", json={"trip_id": trip_id})
    assert rbook.status_code == 200
    assert rbook.json()["cargo"]["status"] == "booked"

    dash = client.get("/api/dashboard").json()
    assert dash["kpis"]["return_cargo_kg"] == 700.0


def test_cancellation_recovery_and_genuine_failure(client):
    client.post("/api/optimisation/reset")
    client.post("/api/optimisation/run")

    # 1st cancellation: TN 37 AB 4821 cancels -> TN 37 CD 7194 recovers 750 kg + 500 kg return!
    rc1 = client.post("/api/cancellation/simulate", json={"reason": "Tyre puncture near Village A"})
    assert rc1.status_code == 200
    rec1 = rc1.json()["recovery"]
    assert rec1["recovered"] is True
    assert rec1["cancelled_vehicle"] == "TN 37 AB 4821"
    assert rec1["replacement_vehicle"] == "TN 37 CD 7194"
    assert rec1["reassigned_shipments"] == 3
    assert rec1["return_cargo_preserved"] is True

    # 2nd cancellation: TN 37 CD 7194 cancels -> TN 41 EF 3308 (800 kg) recovers
    rc2 = client.post("/api/cancellation/simulate", json={"reason": "Driver unavailable"})
    assert rc2.status_code == 200
    rec2 = rc2.json()["recovery"]
    assert rec2["recovered"] is True
    assert rec2["replacement_vehicle"] == "TN 41 EF 3308"

    # 3rd cancellation: TN 41 EF 3308 cancels -> only 600 kg Pickup van remains -> genuine failure!
    rc3 = client.post("/api/cancellation/simulate", json={"reason": "Engine fault"})
    assert rc3.status_code == 200
    rec3 = rc3.json()["recovery"]
    assert rec3["recovered"] is False
    assert "No available replacement vehicle" in rec3["failure_reason"]

    # Reset back to clean state
    rr = client.post("/api/optimisation/reset")
    assert rr.status_code == 200
    assert rr.json()["dashboard"]["kpis"]["pending_cargo_kg"] == 750.0
