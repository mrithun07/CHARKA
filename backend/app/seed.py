"""Database seeding and repeatable demo reset for CHAKRA."""
import datetime as dt
import json
from sqlalchemy.orm import Session

from .database import Base, engine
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
from .pricing import (
    calculate_outbound_pricing,
    calculate_return_pricing,
    compute_transporter_settlement,
)
from .routing import compute_route_geometry, estimated_road_km

DEMO_DATE = "2026-12-05"


def seed_database(db: Session) -> None:
    """Populate locations, users, fleet, pricing config, historical analytics trips, and clean demo batch."""
    if db.query(Location).first():
        return

    # 1. Locations (Coimbatore / Pollachi rural corridor in Tamil Nadu)
    locations_data = [
        ("Village A", "Kinathukadavu Cluster, Coimbatore", "village", 10.8235, 77.0185),
        ("Village B", "Negamam Cluster, Pollachi", "village", 10.7450, 77.1120),
        ("Village C", "Vadasithur Cluster, Coimbatore", "village", 10.7940, 77.1450),
        ("Village D", "Sulur Farm Belt, Coimbatore", "village", 10.9620, 77.1180),
        ("Mandi", "Pollachi Gandhi Market APMC", "mandi", 10.6609, 77.0048),
        ("Coimbatore Mandi", "MGR Wholesale Market, Coimbatore", "mandi", 11.0168, 76.9558),
        ("Rural Business", "GreenGrow Agro Centre, Negamam Rd", "business", 10.7780, 77.0420),
        ("Kaveri Agro Supplies", "Sulur Input Depot, Coimbatore", "business", 10.9850, 77.1050),
    ]
    loc_coords = {}
    for name, region, kind, lat, lng in locations_data:
        db.add(Location(name=name, region_label=region, kind=kind, lat=lat, lng=lng))
        loc_coords[name] = (lat, lng)

    # 2. Pricing configuration
    cfg = PricingConfig(
        base_dispatch_fee=150.0,
        default_per_km_rate=18.0,
        platform_fee_pct=0.08,
        traditional_base_fee=320.0,
        traditional_per_km_rate=16.0,
        return_per_km_factor=0.85,
        return_per_kg_fee=0.25,
    )
    db.add(cfg)
    db.flush()

    # 3. Users across all four roles
    admin = User(
        name="Arjun Nair",
        role="admin",
        phone="+91 98422 10400",
        location_name="Mandi",
        organization="CHAKRA Operations Control",
    )
    f_ravi = User(name="Ravi", role="farmer", phone="+91 98422 31001", location_name="Village A", organization="Kinathukadavu FPO")
    f_selvam = User(name="Selvam", role="farmer", phone="+91 98422 31002", location_name="Village B", organization="Negamam Growers")
    f_muthu = User(name="Muthu", role="farmer", phone="+91 98422 31003", location_name="Village C", organization="Vadasithur Farmers")
    f_kavitha = User(name="Kavitha Devi", role="farmer", phone="+91 98422 31004", location_name="Village D", organization="Sulur Collective")

    t_murugan = User(name="Murugan Logistics", role="transporter", phone="+91 98422 42001", location_name="Village A", organization="Murugan Rural Fleet")
    t_kaveri = User(name="Kaveri Rural Transport", role="transporter", phone="+91 98422 42002", location_name="Village D", organization="Kaveri Transport Co.")
    t_senthil = User(name="Senthil Farm Carriers", role="transporter", phone="+91 98422 42003", location_name="Village C", organization="Senthil Carriers")

    b_greengrow = User(name="GreenGrow Agro", role="business", phone="+91 98422 53001", location_name="Rural Business", organization="GreenGrow Agro Inputs Pvt Ltd")
    b_kaveri = User(name="Kaveri Agro Supplies", role="business", phone="+91 98422 53002", location_name="Kaveri Agro Supplies", organization="Kaveri Seeds & Fertiliser")

    db.add_all([admin, f_ravi, f_selvam, f_muthu, f_kavitha, t_murugan, t_kaveri, t_senthil, b_greengrow, b_kaveri])
    db.flush()

    # 4. Fleet
    v_primary = Vehicle(
        owner_id=t_murugan.id,
        registration="TN 37 AB 4821",
        vehicle_type="Mini truck",
        capacity_kg=1000.0,
        current_location="Village A",
        home_location="Village A",
        rate_per_km=17.0,
        is_available=True,
        status_note="Ready at Village A hub",
    )
    v_backup = Vehicle(
        owner_id=t_kaveri.id,
        registration="TN 37 CD 7194",
        vehicle_type="Mini truck",
        capacity_kg=1200.0,
        current_location="Village D",
        home_location="Village A",
        rate_per_km=19.0,
        is_available=True,
        status_note="Available near Sulur corridor",
    )
    v_tractor = Vehicle(
        owner_id=t_senthil.id,
        registration="TN 41 EF 3308",
        vehicle_type="Tractor-trailer",
        capacity_kg=800.0,
        current_location="Village C",
        home_location="Village C",
        rate_per_km=16.0,
        is_available=True,
        status_note="Available for grain & backup produce",
    )
    v_pickup = Vehicle(
        owner_id=t_murugan.id,
        registration="TN 37 GH 9025",
        vehicle_type="Pickup van",
        capacity_kg=600.0,
        current_location="Coimbatore Mandi",
        home_location="Village D",
        rate_per_km=15.0,
        is_available=True,
        status_note="Available for small batches",
    )
    db.add_all([v_primary, v_backup, v_tractor, v_pickup])
    db.flush()

    # 5. Historical completed trips (Jul-Nov 2026) so Analytics charts derive 100% from real DB rows
    historical_specs = [
        ("CHK-2607-001", v_primary, "2026-07-14", ["Village A", "Village B", "Mandi"], ["Mandi", "Rural Business", "Village A"],
         [(f_ravi, "Tomatoes", 280, "Village A", "Mandi"), (f_selvam, "Onions", 260, "Village B", "Mandi")],
         (b_greengrow, "Fertiliser", 400, "Mandi", "Rural Business")),
        ("CHK-2608-002", v_backup, "2026-08-19", ["Village D", "Village A", "Village C", "Mandi"], ["Mandi", "Rural Business", "Village A"],
         [(f_kavitha, "Bananas", 360, "Village D", "Mandi"), (f_ravi, "Tomatoes", 310, "Village A", "Mandi"), (f_muthu, "Potatoes", 240, "Village C", "Mandi")],
         (b_greengrow, "Seeds", 480, "Mandi", "Rural Business")),
        ("CHK-2609-003", v_primary, "2026-09-12", ["Village A", "Village B", "Village C", "Mandi"], ["Mandi", "Rural Business", "Village A"],
         [(f_ravi, "Onions", 320, "Village A", "Mandi"), (f_selvam, "Tomatoes", 280, "Village B", "Mandi"), (f_muthu, "Potatoes", 220, "Village C", "Mandi")],
         (b_greengrow, "Fertiliser", 550, "Mandi", "Rural Business")),
        ("CHK-2610-004", v_tractor, "2026-10-18", ["Village C", "Village B", "Mandi"], ["Mandi", "Rural Business", "Village C"],
         [(f_muthu, "Wheat", 340, "Village C", "Mandi"), (f_selvam, "Millets", 290, "Village B", "Mandi")],
         (b_greengrow, "Animal Feed", 420, "Mandi", "Rural Business")),
        ("CHK-2611-005", v_primary, "2026-11-21", ["Village A", "Village B", "Village C", "Mandi"], ["Mandi", "Rural Business", "Village A"],
         [(f_ravi, "Tomatoes", 340, "Village A", "Mandi"), (f_selvam, "Onions", 290, "Village B", "Mandi"), (f_muthu, "Potatoes", 240, "Village C", "Mandi")],
         (b_greengrow, "Fertiliser", 600, "Mandi", "Rural Business")),
    ]

    for code, veh, tdate, out_wp, ret_wp, farm_items, biz_item in historical_specs:
        out_geom = compute_route_geometry(out_wp, loc_coords, offset_sign=1, try_osrm=False)
        ret_geom = compute_route_geometry(ret_wp, loc_coords, offset_sign=-1, try_osrm=False)
        out_kg = sum(x[2] for x in farm_items)

        temp_rows = []
        for idx_s, (usr, crop, qkg, orig, dest) in enumerate(farm_items):
            s_obj = Shipment(
                farmer_id=usr.id,
                crop_type=crop,
                cargo_category="perishable_produce",
                quantity_kg=qkg,
                pickup_location=orig,
                destination_mandi=dest,
                pickup_date=tdate,
                preferred_time="06:00 AM - 08:00 AM",
                delivery_deadline=tdate,
                status="completed",
                is_historical=True,
            )
            db.add(s_obj)
            db.flush()
            temp_rows.append((s_obj, estimated_road_km(loc_coords[orig], loc_coords[dest])))

        out_pricing = calculate_outbound_pricing(
            outbound_km=out_geom["distance_km"],
            vehicle_rate_per_km=veh.rate_per_km,
            shipments=[{"id": s.id, "quantity_kg": s.quantity_kg, "direct_km": dkm} for s, dkm in temp_rows],
            cfg=cfg,
        )
        b_usr, b_type, b_kg, b_pick, b_deliv = biz_item
        direct_b_km = estimated_road_km(loc_coords[b_pick], loc_coords[b_deliv])
        ret_pricing = calculate_return_pricing(
            return_km=ret_geom["distance_km"],
            direct_business_km=direct_b_km,
            return_kg=b_kg,
            vehicle_rate_per_km=veh.rate_per_km,
            cfg=cfg,
        )
        settlement = compute_transporter_settlement(out_pricing["total_outbound_charge"], ret_pricing["return_charge"], cfg)
        trad_out_sum = sum(a["traditional_cost"] for a in out_pricing["allocations"])

        hist_trip = Trip(
            trip_code=code,
            vehicle_id=veh.id,
            trip_date=tdate,
            status="completed",
            is_historical=True,
            outbound_kg=out_kg,
            outbound_km=out_geom["distance_km"],
            outbound_utilisation_pct=round((out_kg / veh.capacity_kg) * 100.0, 1),
            outbound_charge=out_pricing["total_outbound_charge"],
            traditional_outbound_estimate=trad_out_sum,
            return_kg=b_kg,
            return_km=ret_geom["distance_km"],
            return_utilisation_pct=round((b_kg / veh.capacity_kg) * 100.0, 1),
            return_charge=ret_pricing["return_charge"],
            traditional_return_estimate=ret_pricing["traditional_estimate"],
            transporter_gross_earnings=settlement["gross_earnings"],
            platform_fee=settlement["platform_fee"],
            transporter_net_earnings=settlement["net_earnings"],
            empty_km_avoided=ret_geom["distance_km"],
            outbound_route_json=json.dumps(out_wp),
            return_route_json=json.dumps(ret_wp),
            outbound_polyline_json=json.dumps(out_geom["polyline"]),
            return_polyline_json=json.dumps(ret_geom["polyline"]),
            routing_source=out_geom["routing_source"],
            routing_note=out_geom["routing_note"],
            explanation_json=json.dumps({"historical": True}),
        )
        db.add(hist_trip)
        db.flush()

        alloc_map = {a["shipment_id"]: a for a in out_pricing["allocations"]}
        for s_obj, _ in temp_rows:
            al = alloc_map[s_obj.id]
            s_obj.trip_id = hist_trip.id
            s_obj.share_pct = al["share_pct"]
            s_obj.chakra_cost = al["chakra_cost"]
            s_obj.traditional_cost = al["traditional_cost"]
            s_obj.savings_amount = al["savings_amount"]

        db.add(BusinessCargo(
            business_id=b_usr.id,
            cargo_type=b_type,
            cargo_category="agro_inputs",
            quantity_kg=b_kg,
            pickup_location=b_pick,
            delivery_location=b_deliv,
            required_date=tdate,
            status="completed",
            trip_id=hist_trip.id,
            chakra_charge=ret_pricing["return_charge"],
            traditional_estimate=ret_pricing["traditional_estimate"],
            savings_amount=ret_pricing["savings_amount"],
            is_historical=True,
        ))

    # 6. Exact Live Hackathon Demo Scenario (Section 6)
    demo_shipments = [
        (f_ravi, "Tomatoes", 300.0, "Village A", "Mandi"),
        (f_selvam, "Onions", 250.0, "Village B", "Mandi"),
        (f_muthu, "Potatoes", 200.0, "Village C", "Mandi"),
    ]
    for farmer_u, crop, kg, pickup, mandi in demo_shipments:
        direct_km = estimated_road_km(loc_coords[pickup], loc_coords[mandi])
        trad_cost = float(round(cfg.traditional_base_fee + direct_km * cfg.traditional_per_km_rate))
        db.add(Shipment(
            farmer_id=farmer_u.id,
            crop_type=crop,
            cargo_category="perishable_produce",
            quantity_kg=kg,
            pickup_location=pickup,
            destination_mandi=mandi,
            pickup_date=DEMO_DATE,
            preferred_time="06:00 AM - 08:00 AM",
            delivery_deadline=DEMO_DATE,
            status="pending",
            traditional_cost=trad_cost,
            is_historical=False,
        ))

    # Rural Business return cargo request: GreenGrow Agro — 500 kg Fertiliser, Mandi -> Rural Business
    b_direct_km = estimated_road_km(loc_coords["Mandi"], loc_coords["Rural Business"])
    b_trad_est = float(round((cfg.traditional_base_fee + b_direct_km * cfg.traditional_per_km_rate * 1.15) + 500.0 * 0.15))
    db.add(BusinessCargo(
        business_id=b_greengrow.id,
        cargo_type="Fertiliser",
        cargo_category="agro_inputs",
        quantity_kg=500.0,
        pickup_location="Mandi",
        delivery_location="Rural Business",
        required_date=DEMO_DATE,
        status="pending",
        traditional_estimate=b_trad_est,
        is_historical=False,
    ))

    db.add(Notification(
        target_role="all",
        severity="info",
        title="Demo Batch Ready for Optimisation",
        message="3 farmer shipments (Ravi 300 kg, Selvam 250 kg, Muthu 200 kg) and 1 return request (GreenGrow Agro 500 kg Fertiliser) loaded.",
    ))
    db.commit()


def reset_demo_database(db: Session) -> None:
    """Drop and recreate all tables, then re-seed cleanly for repeatable demos."""
    db.rollback()
    db.close()
    engine.dispose()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    from .database import SessionLocal
    fresh = SessionLocal()
    try:
        seed_database(fresh)
    finally:
        fresh.close()
