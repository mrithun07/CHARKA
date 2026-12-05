"""Shared query and serialization helpers for CHAKRA API endpoints."""
import json
from typing import Dict, List, Optional
from sqlalchemy.orm import Session

from .models import (
    BusinessCargo,
    Location,
    Notification,
    OptimisationRun,
    PricingConfig,
    Shipment,
    Trip,
    User,
    Vehicle,
)
from .optimiser import ACTIVE_TRIP_STATUSES
from .pricing import PRICING_DISCLAIMER


def serialize_location(loc: Location) -> dict:
    return {
        "id": loc.id,
        "name": loc.name,
        "region_label": loc.region_label,
        "kind": loc.kind,
        "lat": loc.lat,
        "lng": loc.lng,
    }


def serialize_vehicle(v: Vehicle, user_map: Dict[int, User], active_vehicle_ids: set) -> dict:
    owner = user_map.get(v.owner_id)
    return {
        "id": v.id,
        "registration": v.registration,
        "vehicle_type": v.vehicle_type,
        "capacity_kg": v.capacity_kg,
        "current_location": v.current_location,
        "home_location": v.home_location,
        "rate_per_km": v.rate_per_km,
        "is_available": v.is_available,
        "is_busy": v.id in active_vehicle_ids,
        "status_note": v.status_note,
        "transporter_id": v.owner_id,
        "transporter_name": owner.name if owner else "Unknown",
        "transporter_phone": owner.phone if owner else "",
    }


def serialize_shipment(s: Shipment, user_map: Dict[int, User], trip_map: Dict[int, Trip], vehicle_map: Dict[int, Vehicle]) -> dict:
    farmer = user_map.get(s.farmer_id)
    trip = trip_map.get(s.trip_id) if s.trip_id else None
    vehicle = vehicle_map.get(trip.vehicle_id) if trip else None
    return {
        "id": s.id,
        "farmer_id": s.farmer_id,
        "farmer_name": farmer.name if farmer else "Unknown",
        "farmer_org": farmer.organization if farmer else "",
        "crop_type": s.crop_type,
        "cargo_category": s.cargo_category,
        "quantity_kg": s.quantity_kg,
        "pickup_location": s.pickup_location,
        "destination_mandi": s.destination_mandi,
        "pickup_date": s.pickup_date,
        "preferred_time": s.preferred_time,
        "delivery_deadline": s.delivery_deadline,
        "status": s.status,
        "trip_id": s.trip_id,
        "trip_code": trip.trip_code if trip else None,
        "vehicle_registration": vehicle.registration if vehicle else None,
        "transporter_name": user_map[vehicle.owner_id].name if vehicle and vehicle.owner_id in user_map else None,
        "share_pct": s.share_pct,
        "chakra_cost": s.chakra_cost,
        "traditional_cost": s.traditional_cost,
        "savings_amount": s.savings_amount,
        "is_historical": s.is_historical,
    }


def serialize_business_cargo(bc: BusinessCargo, user_map: Dict[int, User], trip_map: Dict[int, Trip], vehicle_map: Dict[int, Vehicle]) -> dict:
    biz = user_map.get(bc.business_id)
    trip = trip_map.get(bc.trip_id) if bc.trip_id else None
    vehicle = vehicle_map.get(trip.vehicle_id) if trip else None
    return {
        "id": bc.id,
        "business_id": bc.business_id,
        "business_name": biz.name if biz else "Unknown",
        "cargo_type": bc.cargo_type,
        "cargo_category": bc.cargo_category,
        "quantity_kg": bc.quantity_kg,
        "pickup_location": bc.pickup_location,
        "delivery_location": bc.delivery_location,
        "required_date": bc.required_date,
        "status": bc.status,
        "trip_id": bc.trip_id,
        "trip_code": trip.trip_code if trip else None,
        "vehicle_registration": vehicle.registration if vehicle else None,
        "transporter_name": user_map[vehicle.owner_id].name if vehicle and vehicle.owner_id in user_map else None,
        "chakra_charge": bc.chakra_charge,
        "traditional_estimate": bc.traditional_estimate,
        "savings_amount": bc.savings_amount,
        "is_historical": bc.is_historical,
    }


def serialize_trip(
    t: Trip,
    user_map: Dict[int, User],
    vehicle_map: Dict[int, Vehicle],
    shipments_by_trip: Dict[int, List[Shipment]],
    returns_by_trip: Dict[int, List[BusinessCargo]],
) -> dict:
    veh = vehicle_map.get(t.vehicle_id)
    transporter = user_map.get(veh.owner_id) if veh else None
    out_ships = shipments_by_trip.get(t.id, [])
    ret_cargos = returns_by_trip.get(t.id, [])
    return {
        "id": t.id,
        "trip_code": t.trip_code,
        "trip_date": t.trip_date,
        "status": t.status,
        "is_historical": t.is_historical,
        "vehicle_id": t.vehicle_id,
        "vehicle_registration": veh.registration if veh else "Unknown",
        "vehicle_type": veh.vehicle_type if veh else "",
        "vehicle_capacity_kg": veh.capacity_kg if veh else 0.0,
        "vehicle_current_location": veh.current_location if veh else "",
        "transporter_id": veh.owner_id if veh else None,
        "transporter_name": transporter.name if transporter else "Unknown",
        "outbound_kg": t.outbound_kg,
        "outbound_km": t.outbound_km,
        "outbound_utilisation_pct": t.outbound_utilisation_pct,
        "outbound_charge": t.outbound_charge,
        "traditional_outbound_estimate": t.traditional_outbound_estimate,
        "return_kg": t.return_kg,
        "return_km": t.return_km,
        "return_utilisation_pct": t.return_utilisation_pct,
        "return_charge": t.return_charge,
        "traditional_return_estimate": t.traditional_return_estimate,
        "transporter_gross_earnings": t.transporter_gross_earnings,
        "platform_fee": t.platform_fee,
        "transporter_net_earnings": t.transporter_net_earnings,
        "empty_km_avoided": t.empty_km_avoided,
        "outbound_route": json.loads(t.outbound_route_json or "[]"),
        "return_route": json.loads(t.return_route_json or "[]"),
        "outbound_polyline": json.loads(t.outbound_polyline_json or "[]"),
        "return_polyline": json.loads(t.return_polyline_json or "[]"),
        "routing_source": t.routing_source,
        "routing_note": t.routing_note,
        "explanation": json.loads(t.explanation_json or "{}"),
        "shipments": [
            {
                "id": s.id,
                "farmer_name": user_map[s.farmer_id].name if s.farmer_id in user_map else "Unknown",
                "crop_type": s.crop_type,
                "quantity_kg": s.quantity_kg,
                "pickup_location": s.pickup_location,
                "destination_mandi": s.destination_mandi,
                "share_pct": s.share_pct,
                "chakra_cost": s.chakra_cost,
                "traditional_cost": s.traditional_cost,
                "savings_amount": s.savings_amount,
                "status": s.status,
            }
            for s in out_ships
        ],
        "return_cargos": [
            {
                "id": bc.id,
                "business_name": user_map[bc.business_id].name if bc.business_id in user_map else "Unknown",
                "cargo_type": bc.cargo_type,
                "quantity_kg": bc.quantity_kg,
                "pickup_location": bc.pickup_location,
                "delivery_location": bc.delivery_location,
                "chakra_charge": bc.chakra_charge,
                "traditional_estimate": bc.traditional_estimate,
                "savings_amount": bc.savings_amount,
                "status": bc.status,
            }
            for bc in ret_cargos
        ],
    }


def build_dashboard_payload(db: Session) -> dict:
    locations = db.query(Location).all()
    loc_map = {loc.name: loc for loc in locations}
    users = db.query(User).all()
    user_map = {u.id: u for u in users}
    vehicles = db.query(Vehicle).all()
    vehicle_map = {v.id: v for v in vehicles}
    trips = db.query(Trip).all()
    trip_map = {t.id: t for t in trips}

    live_shipments = db.query(Shipment).filter(Shipment.is_historical == False).order_by(Shipment.id.asc()).all()  # noqa: E712
    live_returns = db.query(BusinessCargo).filter(BusinessCargo.is_historical == False).order_by(BusinessCargo.id.asc()).all()  # noqa: E712
    live_trips = [t for t in trips if not t.is_historical]
    active_trips = [t for t in live_trips if t.status in ACTIVE_TRIP_STATUSES]
    active_vehicle_ids = {t.vehicle_id for t in active_trips}

    shipments_by_trip: Dict[int, List[Shipment]] = {}
    for s in live_shipments:
        if s.trip_id:
            shipments_by_trip.setdefault(s.trip_id, []).append(s)

    returns_by_trip: Dict[int, List[BusinessCargo]] = {}
    for bc in live_returns:
        if bc.trip_id:
            returns_by_trip.setdefault(bc.trip_id, []).append(bc)

    serialized_active_trips = [
        serialize_trip(t, user_map, vehicle_map, shipments_by_trip, returns_by_trip)
        for t in active_trips
    ]
    primary_trip = serialized_active_trips[0] if serialized_active_trips else None

    pooled_cargo_kg = sum(t.outbound_kg for t in active_trips)
    pending_cargo_kg = sum(s.quantity_kg for s in live_shipments if s.status in ("pending", "recovery_failed"))
    return_cargo_kg = sum(t.return_kg for t in active_trips)
    farmer_savings = sum(max(0.0, t.traditional_outbound_estimate - t.outbound_charge) for t in active_trips)
    traditional_total = sum(t.traditional_outbound_estimate for t in active_trips)
    chakra_total = sum(t.outbound_charge for t in active_trips)
    savings_pct = round((farmer_savings / traditional_total) * 100.0, 1) if traditional_total > 0 else 0.0
    transporter_earnings = sum(t.transporter_gross_earnings for t in active_trips)
    empty_km_avoided = round(sum(t.empty_km_avoided for t in active_trips), 1)
    vehicle_utilisation_pct = primary_trip["outbound_utilisation_pct"] if primary_trip else 0.0

    # Pooling table rows: show live active shipments (or pending demo shipments pre-optimisation)
    pooling_rows = [
        serialize_shipment(s, user_map, trip_map, vehicle_map)
        for s in live_shipments
    ]
    pooling_totals = {
        "total_kg": round(sum(r["quantity_kg"] for r in pooling_rows), 1),
        "total_share_pct": round(sum(r["share_pct"] for r in pooling_rows), 1),
        "total_chakra_cost": round(sum(r["chakra_cost"] for r in pooling_rows), 1),
        "total_traditional_cost": round(sum(r["traditional_cost"] for r in pooling_rows), 1),
        "total_savings": round(sum(r["savings_amount"] for r in pooling_rows), 1),
    }

    # Build map markers with rich domain popup context
    markers = []
    for loc in locations:
        loc_ships = [s for s in live_shipments if s.pickup_location == loc.name]
        loc_mandi_ships = [s for s in live_shipments if s.destination_mandi == loc.name]
        loc_biz = [bc for bc in live_returns if bc.delivery_location == loc.name or bc.pickup_location == loc.name]
        if loc.name in ("Village D", "Coimbatore Mandi", "Kaveri Agro Supplies") and not loc_ships and not loc_biz:
            # Keep demo map focused on primary operational nodes unless shipments exist there
            continue

        shipment_info = "No active cargo"
        cargo_kg = 0.0
        participant = loc.region_label
        if loc.kind == "village" and loc_ships:
            cargo_kg = sum(s.quantity_kg for s in loc_ships)
            shipment_info = ", ".join(f"{s.crop_type} ({s.quantity_kg:g} kg)" for s in loc_ships)
            participant = ", ".join(user_map[s.farmer_id].name for s in loc_ships)
        elif loc.kind == "mandi":
            cargo_kg = sum(s.quantity_kg for s in loc_mandi_ships)
            ret_at_mandi = [bc for bc in live_returns if bc.pickup_location == loc.name]
            ret_txt = (
                f" | Return pickup: {', '.join(f'{bc.cargo_type} ({bc.quantity_kg:g} kg)' for bc in ret_at_mandi)}"
                if ret_at_mandi
                else ""
            )
            shipment_info = f"Inbound produce drop-off ({cargo_kg:g} kg){ret_txt}"
            participant = "APMC Mandi Market Hub"
        elif loc.kind == "business" and loc_biz:
            cargo_kg = sum(bc.quantity_kg for bc in loc_biz)
            shipment_info = ", ".join(f"{bc.cargo_type} ({bc.quantity_kg:g} kg)" for bc in loc_biz)
            participant = ", ".join(user_map[bc.business_id].name for bc in loc_biz)

        markers.append({
            "name": loc.name,
            "region_label": loc.region_label,
            "kind": loc.kind,
            "lat": loc.lat,
            "lng": loc.lng,
            "shipment_info": shipment_info,
            "cargo_kg": cargo_kg,
            "participant": participant,
        })

    assigned_veh_obj: Optional[Vehicle] = None
    if primary_trip:
        assigned_veh_obj = vehicle_map.get(primary_trip["vehicle_id"])
    else:
        # Show primary available vehicle standby position pre-optimisation
        assigned_veh_obj = next((v for v in vehicles if v.is_available), vehicles[0] if vehicles else None)

    veh_loc = loc_map.get(assigned_veh_obj.current_location) if assigned_veh_obj else None
    map_data = {
        "markers": markers,
        "outbound_waypoints": primary_trip["outbound_route"] if primary_trip else [],
        "return_waypoints": primary_trip["return_route"] if primary_trip else [],
        "outbound_polyline": primary_trip["outbound_polyline"] if primary_trip else [],
        "return_polyline": primary_trip["return_polyline"] if primary_trip else [],
        "outbound_km": primary_trip["outbound_km"] if primary_trip else 0.0,
        "return_km": primary_trip["return_km"] if primary_trip else 0.0,
        "routing_source": primary_trip["routing_source"] if primary_trip else "awaiting_optimisation",
        "routing_note": primary_trip["routing_note"] if primary_trip else "Run CHAKRA Optimisation to compute round-trip road route",
        "vehicle_marker": {
            "registration": assigned_veh_obj.registration,
            "vehicle_type": assigned_veh_obj.vehicle_type,
            "capacity_kg": assigned_veh_obj.capacity_kg,
            "transporter": user_map[assigned_veh_obj.owner_id].name,
            "status": primary_trip["status"] if primary_trip else ("Available" if assigned_veh_obj.is_available else "Unavailable"),
            "location": assigned_veh_obj.current_location,
            "lat": (veh_loc.lat + 0.012) if veh_loc else 10.8355,
            "lng": (veh_loc.lng - 0.012) if veh_loc else 77.0065,
        } if assigned_veh_obj else None,
    }

    latest_run = db.query(OptimisationRun).order_by(OptimisationRun.id.desc()).first()
    latest_opt = None
    if latest_run:
        latest_opt = {
            "id": latest_run.id,
            "run_type": latest_run.run_type,
            "status": latest_run.status,
            "steps": json.loads(latest_run.steps_json or "[]"),
            "summary": json.loads(latest_run.summary_json or "{}"),
            "created_at": latest_run.created_at.isoformat() if latest_run.created_at else None,
        }

    notes = db.query(Notification).order_by(Notification.id.desc()).limit(15).all()
    unread_count = sum(1 for n in notes if not n.is_read)

    # Return cargo summary for vehicle status card
    return_cargo_summary = None
    if primary_trip and primary_trip["return_cargos"]:
        rc = primary_trip["return_cargos"][0]
        return_cargo_summary = (
            f"{rc['quantity_kg']:g} kg {rc['cargo_type']} · {rc['business_name']} "
            f"({rc['pickup_location']} → {rc['delivery_location']})"
        )

    vehicle_status = None
    if primary_trip:
        vehicle_status = {
            "vehicle_id": primary_trip["vehicle_id"],
            "registration": primary_trip["vehicle_registration"],
            "vehicle_type": primary_trip["vehicle_type"],
            "transporter": primary_trip["transporter_name"],
            "capacity_kg": primary_trip["vehicle_capacity_kg"],
            "assigned_cargo_kg": primary_trip["outbound_kg"],
            "utilisation_pct": primary_trip["outbound_utilisation_pct"],
            "return_utilisation_pct": primary_trip["return_utilisation_pct"],
            "status": primary_trip["status"],
            "return_cargo": return_cargo_summary or "No return cargo matched",
            "return_cargo_kg": primary_trip["return_kg"],
            "outbound_route": primary_trip["outbound_route"],
            "return_route": primary_trip["return_route"],
            "outbound_km": primary_trip["outbound_km"],
            "return_km": primary_trip["return_km"],
            "transporter_gross_earnings": primary_trip["transporter_gross_earnings"],
            "transporter_net_earnings": primary_trip["transporter_net_earnings"],
        }

    return {
        "kpis": {
            "pooled_cargo_kg": round(pooled_cargo_kg, 1),
            "pending_cargo_kg": round(pending_cargo_kg, 1),
            "vehicle_utilisation_pct": round(vehicle_utilisation_pct, 1),
            "return_cargo_kg": round(return_cargo_kg, 1),
            "farmer_savings": round(farmer_savings),
            "traditional_total": round(traditional_total),
            "chakra_total": round(chakra_total),
            "savings_pct": savings_pct,
            "transporter_earnings": round(transporter_earnings),
            "empty_km_avoided": empty_km_avoided,
            "active_trips_count": len(active_trips),
        },
        "active_trip": primary_trip,
        "all_active_trips": serialized_active_trips,
        "pooling_rows": pooling_rows,
        "pooling_totals": pooling_totals,
        "vehicle_status": vehicle_status,
        "savings_comparison": {
            "traditional_outbound_total": round(traditional_total),
            "chakra_outbound_total": round(chakra_total),
            "total_farmer_savings": round(farmer_savings),
            "savings_pct": savings_pct,
            "business_return_traditional": round(sum(t.traditional_return_estimate for t in active_trips)),
            "business_return_chakra": round(sum(t.return_charge for t in active_trips)),
            "business_return_savings": round(sum(max(0.0, t.traditional_return_estimate - t.return_charge) for t in active_trips)),
            "individual_farmers": [
                {
                    "farmer_name": r["farmer_name"],
                    "crop_type": r["crop_type"],
                    "quantity_kg": r["quantity_kg"],
                    "traditional_cost": r["traditional_cost"],
                    "chakra_cost": r["chakra_cost"],
                    "savings_amount": r["savings_amount"],
                }
                for r in pooling_rows
            ],
        },
        "map_data": map_data,
        "latest_optimisation": latest_opt,
        "notifications": {
            "unread_count": unread_count,
            "items": [
                {
                    "id": n.id,
                    "target_role": n.target_role,
                    "severity": n.severity,
                    "title": n.title,
                    "message": n.message,
                    "is_read": n.is_read,
                    "created_at": n.created_at.isoformat() if n.created_at else None,
                }
                for n in notes
            ],
        },
        "vehicles": [serialize_vehicle(v, user_map, active_vehicle_ids) for v in vehicles],
        "locations": [serialize_location(loc) for loc in locations],
        "pricing_disclaimer": PRICING_DISCLAIMER,
    }
