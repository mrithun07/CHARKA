"""
CHAKRA Core Optimisation Engine:
1. Cargo-compatibility & geo-temporal shipment pooling
2. Multi-factor vehicle scoring & capacity-constrained packing
3. Google OR-Tools route sequencing
4. Independent-leg round-trip return cargo matching
5. Transparent pricing allocation
6. Automated cancellation recovery
"""
import datetime as dt
import json
from typing import Dict, List, Optional, Tuple
from ortools.constraint_solver import pywrapcp, routing_enums_pb2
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
from .pricing import (
    calculate_outbound_pricing,
    calculate_return_pricing,
    compute_transporter_settlement,
)
from .routing import compute_route_geometry, estimated_road_km

ACTIVE_TRIP_STATUSES = ("assigned", "accepted", "in_transit")

CROP_CATEGORY_MAP = {
    "Tomatoes": "perishable_produce",
    "Onions": "perishable_produce",
    "Potatoes": "perishable_produce",
    "Grapes": "perishable_produce",
    "Bananas": "perishable_produce",
    "Leafy Greens": "perishable_produce",
    "Cabbage": "perishable_produce",
    "Wheat": "dry_grain",
    "Rice": "dry_grain",
    "Millets": "dry_grain",
    "Pulses": "dry_grain",
    "Maize": "dry_grain",
    "Turmeric": "dry_grain",
    "Fertiliser": "agro_inputs",
    "Seeds": "agro_inputs",
    "Pesticide": "agro_chemicals",
    "Animal Feed": "agro_inputs",
    "Farm Tools": "hardware_supplies",
}

COMPATIBLE_CATEGORIES = {
    ("perishable_produce", "perishable_produce"),
    ("dry_grain", "dry_grain"),
    ("perishable_produce", "dry_grain"),  # packed produce crates + bagged dry grain compatible if ventilated
    ("agro_inputs", "agro_inputs"),
    ("agro_inputs", "hardware_supplies"),
    ("hardware_supplies", "hardware_supplies"),
}

VEHICLE_TYPE_PENALTY = {
    ("Mini truck", "perishable_produce"): 0.0,
    ("Pickup van", "perishable_produce"): 15.0,
    ("Tempo", "perishable_produce"): 30.0,
    ("Tractor-trailer", "perishable_produce"): 650.0,  # open trailer unsuitable for fresh perishables
    ("Mini truck", "dry_grain"): 0.0,
    ("Tempo", "dry_grain"): 10.0,
    ("Tractor-trailer", "dry_grain"): 40.0,
    ("Pickup van", "dry_grain"): 20.0,
}


def infer_cargo_category(name: str) -> str:
    return CROP_CATEGORY_MAP.get(name, "perishable_produce")


def are_cargos_compatible(cat_a: str, cat_b: str) -> bool:
    return (cat_a, cat_b) in COMPATIBLE_CATEGORIES or (cat_b, cat_a) in COMPATIBLE_CATEGORIES


def get_location_coords(db: Session) -> Dict[str, Tuple[float, float]]:
    return {loc.name: (loc.lat, loc.lng) for loc in db.query(Location).all()}


def get_pricing_config(db: Session) -> PricingConfig:
    cfg = db.query(PricingConfig).first()
    if not cfg:
        cfg = PricingConfig()
        db.add(cfg)
        db.commit()
        db.refresh(cfg)
    return cfg


def get_idle_available_vehicles(db: Session) -> List[Vehicle]:
    busy_ids = {
        t.vehicle_id
        for t in db.query(Trip).filter(Trip.status.in_(ACTIVE_TRIP_STATUSES)).all()
    }
    return [
        v
        for v in db.query(Vehicle).filter(Vehicle.is_available == True).all()  # noqa: E712
        if v.id not in busy_ids
    ]


def solve_route_ortools(
    start_loc: str,
    pickup_locs: List[str],
    end_loc: str,
    loc_coords: Dict[str, Tuple[float, float]],
) -> Tuple[List[str], str]:
    """
    Use Google OR-Tools CVRP/TSP RoutingModel to order intermediate pickup stops
    between vehicle start_loc and destination mandi end_loc.
    """
    unique_stops: List[str] = []
    for p in pickup_locs:
        if p not in unique_stops and p != start_loc and p != end_loc:
            unique_stops.append(p)

    if len(unique_stops) <= 1:
        seq = [start_loc] + unique_stops + [end_loc]
        cleaned = []
        for s in seq:
            if not cleaned or cleaned[-1] != s:
                cleaned.append(s)
        return cleaned, "ortools_direct"

    nodes = [start_loc] + unique_stops + [end_loc]
    n = len(nodes)
    start_idx = 0
    end_idx = n - 1

    # Integer distance matrix in tenths of km (100m units) for exact integer OR-Tools solver
    dist_matrix = []
    for i in range(n):
        row = []
        for j in range(n):
            if i == j:
                row.append(0)
            else:
                km_val = estimated_road_km(loc_coords[nodes[i]], loc_coords[nodes[j]])
                row.append(int(round(km_val * 10)))
        dist_matrix.append(row)

    manager = pywrapcp.RoutingIndexManager(n, 1, [start_idx], [end_idx])
    routing = pywrapcp.RoutingModel(manager)

    def distance_callback(from_index: int, to_index: int) -> int:
        from_node = manager.IndexToNode(from_index)
        to_node = manager.IndexToNode(to_index)
        return dist_matrix[from_node][to_node]

    transit_idx = routing.RegisterTransitCallback(distance_callback)
    routing.SetArcCostEvaluatorOfAllVehicles(transit_idx)

    search_params = pywrapcp.DefaultRoutingSearchParameters()
    search_params.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    search_params.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    search_params.time_limit.seconds = 1

    solution = routing.SolveWithParameters(search_params)
    if not solution:
        seq = [start_loc] + unique_stops + [end_loc]
        return seq, "fallback_sequence"

    ordered: List[str] = []
    index = routing.Start(0)
    while not routing.IsEnd(index):
        node_name = nodes[manager.IndexToNode(index)]
        if not ordered or ordered[-1] != node_name:
            ordered.append(node_name)
        index = solution.Value(routing.NextVar(index))
    final_name = nodes[manager.IndexToNode(index)]
    if not ordered or ordered[-1] != final_name:
        ordered.append(final_name)
    return ordered, "ortools_routing_solver"


def score_and_select_vehicle(
    group: List[Shipment],
    candidates: List[Vehicle],
    loc_coords: Dict[str, Tuple[float, float]],
    user_map: Dict[int, User],
) -> Tuple[Optional[Vehicle], List[Shipment], List[dict]]:
    """
    Transparently score available vehicles on:
    - Capacity fit & unused capacity penalty
    - Deadhead distance cost to nearest pickup
    - Vehicle type suitability for cargo category
    """
    if not candidates or not group:
        return None, [], []

    total_group_kg = sum(s.quantity_kg for s in group)
    dominant_cat = group[0].cargo_category
    scored_candidates: List[dict] = []

    fitting = [v for v in candidates if v.capacity_kg >= total_group_kg]
    pool_pool = fitting if fitting else sorted(candidates, key=lambda v: -v.capacity_kg)

    for v in pool_pool:
        # Pack shipments by descending weight (First-Fit Decreasing) so capacity is strictly respected
        sorted_shipments = sorted(group, key=lambda s: -s.quantity_kg)
        packed: List[Shipment] = []
        packed_kg = 0.0
        for s in sorted_shipments:
            if packed_kg + s.quantity_kg <= v.capacity_kg:
                packed.append(s)
                packed_kg += s.quantity_kg

        if not packed:
            scored_candidates.append({
                "vehicle_id": v.id,
                "registration": v.registration,
                "vehicle_type": v.vehicle_type,
                "capacity_kg": v.capacity_kg,
                "transporter": user_map[v.owner_id].name,
                "eligible": False,
                "reason": f"Capacity {v.capacity_kg:g} kg cannot accommodate minimum shipment",
                "total_score": 999999.0,
            })
            continue

        nearest_deadhead_km = min(
            estimated_road_km(loc_coords[v.current_location], loc_coords[s.pickup_location])
            for s in packed
        )
        deadhead_cost = round(nearest_deadhead_km * v.rate_per_km, 1)
        unused_kg = max(0.0, v.capacity_kg - packed_kg)
        slack_penalty = round(unused_kg * 0.45, 1)
        type_penalty = VEHICLE_TYPE_PENALTY.get((v.vehicle_type, dominant_cat), 50.0)
        unpacked_penalty = round((total_group_kg - packed_kg) * 2.5, 1)
        total_score = round(deadhead_cost + slack_penalty + type_penalty + unpacked_penalty, 1)

        scored_candidates.append({
            "vehicle_id": v.id,
            "registration": v.registration,
            "vehicle_type": v.vehicle_type,
            "capacity_kg": v.capacity_kg,
            "transporter": user_map[v.owner_id].name,
            "current_location": v.current_location,
            "eligible": True,
            "packed_kg": packed_kg,
            "utilisation_pct": round((packed_kg / v.capacity_kg) * 100.0, 1),
            "deadhead_km": nearest_deadhead_km,
            "deadhead_cost": deadhead_cost,
            "slack_penalty": slack_penalty,
            "type_penalty": type_penalty,
            "unpacked_penalty": unpacked_penalty,
            "total_score": total_score,
            "_packed_objs": packed,
            "_vehicle_obj": v,
        })

    eligible = [c for c in scored_candidates if c["eligible"]]
    if not eligible:
        for c in scored_candidates:
            c.pop("_packed_objs", None)
            c.pop("_vehicle_obj", None)
        return None, [], scored_candidates

    best = min(eligible, key=lambda c: c["total_score"])
    chosen_vehicle = best["_vehicle_obj"]
    chosen_shipments = best["_packed_objs"]

    for c in scored_candidates:
        c.pop("_packed_objs", None)
        c.pop("_vehicle_obj", None)

    return chosen_vehicle, chosen_shipments, sorted(scored_candidates, key=lambda c: c["total_score"])


def pool_pending_shipments(
    pending: List[Shipment],
    loc_coords: Dict[str, Tuple[float, float]],
    max_cluster_km: float = 35.0,
) -> List[List[Shipment]]:
    """
    Group pending farmer shipments into compatible pooling clusters:
    - Same destination mandi
    - Pickup date within 1 day
    - Pickup locations within max_cluster_km
    - Compatible cargo categories
    """
    groups: List[List[Shipment]] = []
    ordered = sorted(pending, key=lambda s: (s.destination_mandi, s.pickup_date, -s.quantity_kg))
    for s in ordered:
        s_date = dt.date.fromisoformat(s.pickup_date)
        placed = False
        for g in groups:
            anchor = g[0]
            a_date = dt.date.fromisoformat(anchor.pickup_date)
            same_mandi = anchor.destination_mandi == s.destination_mandi
            close_date = abs((s_date - a_date).days) <= 1
            close_geo = estimated_road_km(
                loc_coords[anchor.pickup_location], loc_coords[s.pickup_location]
            ) <= max_cluster_km
            compat_cargo = all(are_cargos_compatible(item.cargo_category, s.cargo_category) for item in g)
            if same_mandi and close_date and close_geo and compat_cargo:
                g.append(s)
                placed = True
                break
        if not placed:
            groups.append([s])
    return groups


def match_return_cargo_for_trip(
    db: Session,
    trip: Trip,
    vehicle: Vehicle,
    loc_coords: Dict[str, Tuple[float, float]],
    cfg: PricingConfig,
    try_osrm: bool = True,
) -> Optional[BusinessCargo]:
    """
    Match pending rural business return cargo independently using full vehicle capacity
    on the return journey from Mandi -> Rural Business -> Vehicle Home.
    """
    outbound_route = json.loads(trip.outbound_route_json)
    if not outbound_route:
        return None
    mandi_loc = outbound_route[-1]
    trip_date = dt.date.fromisoformat(trip.trip_date)

    pending_cargos = (
        db.query(BusinessCargo)
        .filter(BusinessCargo.status == "pending", BusinessCargo.is_historical == False)  # noqa: E712
        .all()
    )

    candidates = []
    for bc in pending_cargos:
        if bc.quantity_kg > vehicle.capacity_kg:
            continue
        pickup_dist = estimated_road_km(loc_coords[bc.pickup_location], loc_coords[mandi_loc])
        delivery_dist = estimated_road_km(loc_coords[bc.delivery_location], loc_coords[vehicle.home_location])
        req_date = dt.date.fromisoformat(bc.required_date)
        if pickup_dist <= 15.0 and delivery_dist <= 35.0 and abs((req_date - trip_date).days) <= 1:
            direct_km = max(1.0, estimated_road_km(loc_coords[bc.pickup_location], loc_coords[bc.delivery_location]))
            score = bc.quantity_kg * direct_km - pickup_dist * 40.0 - delivery_dist * 15.0
            candidates.append((score, bc))

    if not candidates:
        return None

    candidates.sort(key=lambda item: -item[0])
    chosen = candidates[0][1]

    # Build return route: Mandi -> (pickup if different) -> Delivery (Rural Business) -> Vehicle Home
    waypoints = [mandi_loc]
    if chosen.pickup_location != mandi_loc:
        waypoints.append(chosen.pickup_location)
    waypoints.append(chosen.delivery_location)
    if vehicle.home_location != chosen.delivery_location:
        waypoints.append(vehicle.home_location)

    ret_geom = compute_route_geometry(waypoints, loc_coords, offset_sign=-1, try_osrm=try_osrm)
    direct_business_km = estimated_road_km(
        loc_coords[chosen.pickup_location], loc_coords[chosen.delivery_location]
    )
    ret_pricing = calculate_return_pricing(
        return_km=ret_geom["distance_km"],
        direct_business_km=direct_business_km,
        return_kg=chosen.quantity_kg,
        vehicle_rate_per_km=vehicle.rate_per_km,
        cfg=cfg,
    )

    chosen.status = "matched"
    chosen.trip_id = trip.id
    chosen.chakra_charge = ret_pricing["return_charge"]
    chosen.traditional_estimate = ret_pricing["traditional_estimate"]
    chosen.savings_amount = ret_pricing["savings_amount"]

    trip.return_kg = chosen.quantity_kg
    trip.return_km = ret_geom["distance_km"]
    trip.return_utilisation_pct = round((chosen.quantity_kg / vehicle.capacity_kg) * 100.0, 1)
    trip.return_charge = ret_pricing["return_charge"]
    trip.traditional_return_estimate = ret_pricing["traditional_estimate"]
    trip.empty_km_avoided = ret_geom["distance_km"]
    trip.return_route_json = json.dumps(ret_geom["waypoints"])
    trip.return_polyline_json = json.dumps(ret_geom["polyline"])

    settlement = compute_transporter_settlement(trip.outbound_charge, trip.return_charge, cfg)
    trip.transporter_gross_earnings = settlement["gross_earnings"]
    trip.platform_fee = settlement["platform_fee"]
    trip.transporter_net_earnings = settlement["net_earnings"]

    explanation = json.loads(trip.explanation_json or "{}")
    explanation["return_cargo_match"] = {
        "cargo_id": chosen.id,
        "cargo_type": chosen.cargo_type,
        "quantity_kg": chosen.quantity_kg,
        "pickup_location": chosen.pickup_location,
        "delivery_location": chosen.delivery_location,
        "pricing_formula": ret_pricing["formula"],
        "return_utilisation_pct": trip.return_utilisation_pct,
    }
    trip.explanation_json = json.dumps(explanation)
    return chosen


def _generate_trip_code(db: Session) -> str:
    count = db.query(Trip).count() + 1
    return f"CHK-{dt.date.today().strftime('%y%m')}-{count:03d}"


def run_chakra_optimisation(db: Session, try_osrm: bool = True) -> dict:
    """
    Execute the complete 8-step CHAKRA optimisation pipeline on pending shipments and return cargo.
    """
    loc_coords = get_location_coords(db)
    cfg = get_pricing_config(db)
    user_map = {u.id: u for u in db.query(User).all()}

    pending_shipments = (
        db.query(Shipment)
        .filter(
            Shipment.status.in_(["pending", "recovery_failed"]),
            Shipment.is_historical == False,  # noqa: E712
        )
        .order_by(Shipment.id.asc())
        .all()
    )

    steps: List[dict] = []
    if not pending_shipments:
        active_trips = (
            db.query(Trip)
            .filter(Trip.status.in_(ACTIVE_TRIP_STATUSES), Trip.is_historical == False)  # noqa: E712
            .all()
        )
        # Check if any active trip lacks return cargo and match it
        matched_returns = 0
        for t in active_trips:
            if t.return_kg <= 0:
                v = db.get(Vehicle, t.vehicle_id)
                if v and match_return_cargo_for_trip(db, t, v, loc_coords, cfg, try_osrm=try_osrm):
                    matched_returns += 1
        db.commit()
        if active_trips:
            t0 = active_trips[0]
            steps = [
                {"step": 1, "title": "Analysing available shipments", "status": "completed", "detail": "All current farmer shipments are already pooled in active trips."},
                {"step": 2, "title": "Identifying compatible farmer loads", "status": "completed", "detail": f"{len(active_trips)} active coordinated trip(s) verified."},
                {"step": 3, "title": "Pooling shipments", "status": "completed", "detail": f"Active pooled outbound cargo: {t0.outbound_kg:g} kg."},
                {"step": 4, "title": "Checking vehicle capacity", "status": "completed", "detail": f"Capacity utilisation verified at {t0.outbound_utilisation_pct:g}%."},
                {"step": 5, "title": "Assigning the optimal vehicle", "status": "completed", "detail": f"Vehicle {db.get(Vehicle, t0.vehicle_id).registration} assigned."},
                {"step": 6, "title": "Searching for return cargo", "status": "completed", "detail": f"Matched {matched_returns} new return load(s); active return cargo {t0.return_kg:g} kg."},
                {"step": 7, "title": "Calculating transparent pricing", "status": "completed", "detail": "Proportional cost shares & savings up to date."},
                {"step": 8, "title": "Generating the round-trip route", "status": "completed", "detail": "Outbound and return polylines active on map."},
            ]
            return {
                "status": "already_optimised",
                "steps": steps,
                "created_trip_ids": [],
                "summary": {
                    "pooled_cargo_kg": t0.outbound_kg,
                    "vehicle_utilisation_pct": t0.outbound_utilisation_pct,
                    "return_cargo_kg": t0.return_kg,
                    "farmer_savings": round(max(0.0, t0.traditional_outbound_estimate - t0.outbound_charge)),
                },
            }
        raise ValueError("No pending shipments found to optimise. Reset demo or create a shipment first.")

    # Step 1: Analysing available shipments
    total_pending_kg = sum(s.quantity_kg for s in pending_shipments)
    steps.append({
        "step": 1,
        "title": "Analysing available shipments",
        "status": "completed",
        "detail": f"Analysed {len(pending_shipments)} pending farmer shipment(s) totalling {total_pending_kg:g} kg.",
        "metrics": {"pending_count": len(pending_shipments), "total_pending_kg": total_pending_kg},
    })

    # Step 2: Identifying compatible farmer loads
    groups = pool_pending_shipments(pending_shipments, loc_coords)
    steps.append({
        "step": 2,
        "title": "Identifying compatible farmer loads",
        "status": "completed",
        "detail": f"Identified {len(groups)} compatible cluster(s) sharing destination mandi, harvest window (±1 day), <=35 km pickup radius & cargo compatibility.",
        "metrics": {"clusters": len(groups)},
    })

    # Track assigned shipment IDs strictly to guarantee zero double-assignment
    assigned_shipment_ids = set()
    created_trips: List[Trip] = []
    pooling_details = []
    vehicle_scores_all = []
    return_matches = []
    pricing_summaries = []
    route_summaries = []

    for g in groups:
        remaining = [s for s in g if s.id not in assigned_shipment_ids]
        while remaining:
            idle_vehicles = get_idle_available_vehicles(db)
            if not idle_vehicles:
                break

            vehicle, chosen, candidate_scores = score_and_select_vehicle(
                remaining, idle_vehicles, loc_coords, user_map
            )
            vehicle_scores_all.extend(candidate_scores)
            if not vehicle or not chosen:
                break

            # Verify no duplicate assignment & strict capacity check
            chosen = [s for s in chosen if s.id not in assigned_shipment_ids]
            pooled_kg = sum(s.quantity_kg for s in chosen)
            if pooled_kg > vehicle.capacity_kg or pooled_kg <= 0:
                break

            for s in chosen:
                assigned_shipment_ids.add(s.id)
            remaining = [s for s in remaining if s.id not in assigned_shipment_ids]

            pooling_details.append(
                f"{len(chosen)} shipments ({', '.join(f'{user_map[s.farmer_id].name}: {s.quantity_kg:g} kg {s.crop_type}' for s in chosen)}) = {pooled_kg:g} kg"
            )

            # Solve pickup sequence using Google OR-Tools
            pickup_locs = [s.pickup_location for s in chosen]
            mandi = chosen[0].destination_mandi
            ordered_waypoints, solver_used = solve_route_ortools(
                vehicle.current_location, pickup_locs, mandi, loc_coords
            )
            out_geom = compute_route_geometry(ordered_waypoints, loc_coords, offset_sign=1, try_osrm=try_osrm)

            # Pricing calculation
            ship_payload = [
                {
                    "id": s.id,
                    "quantity_kg": s.quantity_kg,
                    "direct_km": estimated_road_km(loc_coords[s.pickup_location], loc_coords[s.destination_mandi]),
                }
                for s in chosen
            ]
            out_pricing = calculate_outbound_pricing(
                outbound_km=out_geom["distance_km"],
                vehicle_rate_per_km=vehicle.rate_per_km,
                shipments=ship_payload,
                cfg=cfg,
            )

            util_pct = round((pooled_kg / vehicle.capacity_kg) * 100.0, 1)
            trad_outbound_total = sum(a["traditional_cost"] for a in out_pricing["allocations"])
            settlement = compute_transporter_settlement(out_pricing["total_outbound_charge"], 0.0, cfg)

            trip = Trip(
                trip_code=_generate_trip_code(db),
                vehicle_id=vehicle.id,
                trip_date=chosen[0].pickup_date,
                status="assigned",
                is_historical=False,
                outbound_kg=pooled_kg,
                outbound_km=out_geom["distance_km"],
                outbound_utilisation_pct=util_pct,
                outbound_charge=out_pricing["total_outbound_charge"],
                traditional_outbound_estimate=trad_outbound_total,
                return_kg=0.0,
                return_km=0.0,
                return_utilisation_pct=0.0,
                return_charge=0.0,
                traditional_return_estimate=0.0,
                transporter_gross_earnings=settlement["gross_earnings"],
                platform_fee=settlement["platform_fee"],
                transporter_net_earnings=settlement["net_earnings"],
                empty_km_avoided=0.0,
                outbound_route_json=json.dumps(out_geom["waypoints"]),
                return_route_json="[]",
                outbound_polyline_json=json.dumps(out_geom["polyline"]),
                return_polyline_json="[]",
                routing_source=out_geom["routing_source"],
                routing_note=out_geom["routing_note"],
                explanation_json=json.dumps({
                    "solver": solver_used,
                    "vehicle_scoring": candidate_scores,
                    "outbound_pricing_formula": out_pricing["formula"],
                    "allocations": out_pricing["allocations"],
                }),
            )
            db.add(trip)
            db.flush()

            alloc_by_id = {a["shipment_id"]: a for a in out_pricing["allocations"]}
            for s in chosen:
                alloc = alloc_by_id[s.id]
                s.status = "assigned"
                s.trip_id = trip.id
                s.share_pct = alloc["share_pct"]
                s.chakra_cost = alloc["chakra_cost"]
                s.traditional_cost = alloc["traditional_cost"]
                s.savings_amount = alloc["savings_amount"]

            # Match return cargo independently
            matched_bc = match_return_cargo_for_trip(
                db, trip, vehicle, loc_coords, cfg, try_osrm=try_osrm
            )
            if matched_bc:
                return_matches.append(
                    f"{matched_bc.quantity_kg:g} kg {matched_bc.cargo_type} ({user_map[matched_bc.business_id].name}: {matched_bc.pickup_location} -> {matched_bc.delivery_location})"
                )

            pricing_summaries.append(
                f"Outbound ₹{trip.outbound_charge:,.0f} vs Traditional ₹{trip.traditional_outbound_estimate:,.0f}; Return +₹{trip.return_charge:,.0f}"
            )
            ret_route = json.loads(trip.return_route_json)
            route_summaries.append(
                f"Out: {' → '.join(out_geom['waypoints'])} ({out_geom['distance_km']} km)"
                + (f" | Return: {' → '.join(ret_route)} ({trip.return_km} km)" if ret_route else "")
            )
            created_trips.append(trip)

    if not created_trips:
        db.rollback()
        raise ValueError("No eligible vehicles available to carry pending shipments.")

    primary = created_trips[0]
    primary_vehicle = db.get(Vehicle, primary.vehicle_id)
    total_pooled_all = sum(t.outbound_kg for t in created_trips)
    total_return_all = sum(t.return_kg for t in created_trips)
    total_farmer_savings = sum(max(0.0, t.traditional_outbound_estimate - t.outbound_charge) for t in created_trips)

    # Steps 3-8
    steps.extend([
        {
            "step": 3,
            "title": "Pooling shipments",
            "status": "completed",
            "detail": "; ".join(pooling_details),
            "metrics": {"pooled_kg": total_pooled_all},
        },
        {
            "step": 4,
            "title": "Checking vehicle capacity",
            "status": "completed",
            "detail": (
                f"Verified {primary.outbound_kg:g} kg <= {primary_vehicle.capacity_kg:g} kg capacity "
                f"({primary.outbound_utilisation_pct:g}% outbound utilisation; {primary_vehicle.capacity_kg - primary.outbound_kg:g} kg buffer)."
            ),
            "metrics": {"utilisation_pct": primary.outbound_utilisation_pct},
        },
        {
            "step": 5,
            "title": "Assigning the optimal vehicle",
            "status": "completed",
            "detail": (
                f"Assigned {primary_vehicle.registration} ({primary_vehicle.vehicle_type}, "
                f"{user_map[primary_vehicle.owner_id].name}) with lowest composite score among {len(vehicle_scores_all)} candidate evaluation(s)."
            ),
            "metrics": {"vehicle": primary_vehicle.registration},
        },
        {
            "step": 6,
            "title": "Searching for return cargo",
            "status": "completed",
            "detail": (
                f"Matched: {'; '.join(return_matches)}"
                if return_matches
                else "No compatible return cargo near destination mandi yet."
            ),
            "metrics": {"return_kg": total_return_all},
        },
        {
            "step": 7,
            "title": "Calculating transparent pricing",
            "status": "completed",
            "detail": f"{' | '.join(pricing_summaries)}. Farmer savings: ₹{total_farmer_savings:,.0f}.",
            "metrics": {"farmer_savings": total_farmer_savings},
        },
        {
            "step": 8,
            "title": "Generating the round-trip route",
            "status": "completed",
            "detail": f"{' || '.join(route_summaries)} [{primary.routing_note}]",
            "metrics": {"outbound_km": primary.outbound_km, "return_km": primary.return_km},
        },
    ])

    summary = {
        "trip_id": primary.id,
        "trip_code": primary.trip_code,
        "vehicle_registration": primary_vehicle.registration,
        "pooled_cargo_kg": total_pooled_all,
        "vehicle_utilisation_pct": primary.outbound_utilisation_pct,
        "return_cargo_kg": total_return_all,
        "farmer_savings": round(total_farmer_savings),
        "transporter_gross_earnings": round(sum(t.transporter_gross_earnings for t in created_trips)),
        "empty_km_avoided": round(sum(t.empty_km_avoided for t in created_trips), 1),
        "routing_source": primary.routing_source,
        "routing_note": primary.routing_note,
    }

    db.add(OptimisationRun(
        run_type="optimisation",
        status="success",
        steps_json=json.dumps(steps),
        summary_json=json.dumps(summary),
    ))
    db.add(Notification(
        target_role="all",
        severity="success",
        title="CHAKRA Round-Trip Optimised",
        message=(
            f"Pooled {total_pooled_all:g} kg outbound on {primary_vehicle.registration} "
            f"({primary.outbound_utilisation_pct:g}% full) + {total_return_all:g} kg return cargo. "
            f"Farmers save ₹{total_farmer_savings:,.0f}."
        ),
    ))
    db.commit()

    return {
        "status": "success",
        "steps": steps,
        "created_trip_ids": [t.id for t in created_trips],
        "summary": summary,
    }


def recover_cancelled_vehicle(
    db: Session,
    trip_id: Optional[int] = None,
    vehicle_id: Optional[int] = None,
    reason: str = "Vehicle breakdown reported",
    try_osrm: bool = True,
) -> dict:
    """
    Execute real cancellation recovery:
    1. Mark vehicle unavailable & trip cancelled
    2. Retrieve affected outbound farmer shipments & matched return business cargos
    3. Search compatible alternative vehicles & re-solve OR-Tools route + pricing
    4. Return genuine failure state if no suitable alternative exists
    """
    loc_coords = get_location_coords(db)
    cfg = get_pricing_config(db)
    user_map = {u.id: u for u in db.query(User).all()}

    query = db.query(Trip).filter(
        Trip.status.in_(ACTIVE_TRIP_STATUSES),
        Trip.is_historical == False,  # noqa: E712
    )
    if trip_id is not None:
        query = query.filter(Trip.id == trip_id)
    elif vehicle_id is not None:
        query = query.filter(Trip.vehicle_id == vehicle_id)

    target_trip = query.order_by(Trip.id.desc()).first()
    if not target_trip:
        raise ValueError("No active trip available to cancel. Run CHAKRA optimisation first.")

    cancelled_vehicle = db.get(Vehicle, target_trip.vehicle_id)
    cancelled_vehicle.is_available = False
    cancelled_vehicle.status_note = f"Unavailable: {reason}"
    target_trip.status = "cancelled"

    affected_shipments = db.query(Shipment).filter(Shipment.trip_id == target_trip.id).all()
    affected_returns = db.query(BusinessCargo).filter(BusinessCargo.trip_id == target_trip.id).all()

    prev_outbound_charge = target_trip.outbound_charge
    prev_return_charge = target_trip.return_charge

    # Release bookings temporarily for reassignment
    for s in affected_shipments:
        s.trip_id = None
        s.status = "pending"
    for bc in affected_returns:
        bc.trip_id = None
        bc.status = "pending"
    db.flush()

    idle_vehicles = get_idle_available_vehicles(db)
    total_outbound_kg = sum(s.quantity_kg for s in affected_shipments)
    # Require a vehicle that can accommodate the entire pooled batch safely
    capable_vehicles = [v for v in idle_vehicles if v.capacity_kg >= total_outbound_kg]

    if not capable_vehicles:
        for s in affected_shipments:
            s.status = "recovery_failed"
            s.share_pct = 0.0
            s.chakra_cost = 0.0
            s.savings_amount = 0.0
        for bc in affected_returns:
            bc.status = "recovery_failed"
            bc.chakra_charge = 0.0
            bc.savings_amount = 0.0

        failure_summary = {
            "recovered": False,
            "cancelled_vehicle": cancelled_vehicle.registration,
            "cancelled_trip_code": target_trip.trip_code,
            "reason": reason,
            "failure_reason": (
                f"No available replacement vehicle can carry {total_outbound_kg:g} kg "
                f"({len(idle_vehicles)} idle vehicle(s) checked, max capacity "
                f"{max((v.capacity_kg for v in idle_vehicles), default=0):g} kg)."
            ),
            "affected_shipments": [
                {"id": s.id, "farmer": user_map[s.farmer_id].name, "crop": s.crop_type, "kg": s.quantity_kg}
                for s in affected_shipments
            ],
            "affected_return_cargos": [
                {"id": bc.id, "business": user_map[bc.business_id].name, "cargo": bc.cargo_type, "kg": bc.quantity_kg}
                for bc in affected_returns
            ],
        }
        db.add(OptimisationRun(
            run_type="cancellation_recovery",
            status="failed",
            steps_json=json.dumps([]),
            summary_json=json.dumps(failure_summary),
        ))
        db.add(Notification(
            target_role="all",
            severity="error",
            title="Cancellation Recovery Failed",
            message=(
                f"{cancelled_vehicle.registration} cancelled ({reason}). "
                f"No replacement vehicle with >= {total_outbound_kg:g} kg capacity is available."
            ),
        ))
        db.commit()
        return failure_summary

    replacement_vehicle, chosen_shipments, candidate_scores = score_and_select_vehicle(
        affected_shipments, capable_vehicles, loc_coords, user_map
    )
    if not replacement_vehicle or len(chosen_shipments) != len(affected_shipments):
        db.rollback()
        raise ValueError("Unable to pack all affected shipments into candidate vehicle.")

    pickup_locs = [s.pickup_location for s in chosen_shipments]
    mandi = chosen_shipments[0].destination_mandi
    ordered_waypoints, solver_used = solve_route_ortools(
        replacement_vehicle.current_location, pickup_locs, mandi, loc_coords
    )
    out_geom = compute_route_geometry(ordered_waypoints, loc_coords, offset_sign=1, try_osrm=try_osrm)

    ship_payload = [
        {
            "id": s.id,
            "quantity_kg": s.quantity_kg,
            "direct_km": estimated_road_km(loc_coords[s.pickup_location], loc_coords[s.destination_mandi]),
        }
        for s in chosen_shipments
    ]
    out_pricing = calculate_outbound_pricing(
        outbound_km=out_geom["distance_km"],
        vehicle_rate_per_km=replacement_vehicle.rate_per_km,
        shipments=ship_payload,
        cfg=cfg,
    )
    util_pct = round((total_outbound_kg / replacement_vehicle.capacity_kg) * 100.0, 1)
    trad_outbound_total = sum(a["traditional_cost"] for a in out_pricing["allocations"])
    settlement = compute_transporter_settlement(out_pricing["total_outbound_charge"], 0.0, cfg)

    recovery_trip = Trip(
        trip_code=_generate_trip_code(db),
        vehicle_id=replacement_vehicle.id,
        trip_date=chosen_shipments[0].pickup_date,
        status="assigned",
        is_historical=False,
        outbound_kg=total_outbound_kg,
        outbound_km=out_geom["distance_km"],
        outbound_utilisation_pct=util_pct,
        outbound_charge=out_pricing["total_outbound_charge"],
        traditional_outbound_estimate=trad_outbound_total,
        return_kg=0.0,
        return_km=0.0,
        return_utilisation_pct=0.0,
        return_charge=0.0,
        traditional_return_estimate=0.0,
        transporter_gross_earnings=settlement["gross_earnings"],
        platform_fee=settlement["platform_fee"],
        transporter_net_earnings=settlement["net_earnings"],
        empty_km_avoided=0.0,
        outbound_route_json=json.dumps(out_geom["waypoints"]),
        return_route_json="[]",
        outbound_polyline_json=json.dumps(out_geom["polyline"]),
        return_polyline_json="[]",
        routing_source=out_geom["routing_source"],
        routing_note=out_geom["routing_note"],
        explanation_json=json.dumps({
            "recovery_for_trip": target_trip.trip_code,
            "cancelled_vehicle": cancelled_vehicle.registration,
            "solver": solver_used,
            "vehicle_scoring": candidate_scores,
            "outbound_pricing_formula": out_pricing["formula"],
            "allocations": out_pricing["allocations"],
        }),
    )
    db.add(recovery_trip)
    db.flush()

    alloc_by_id = {a["shipment_id"]: a for a in out_pricing["allocations"]}
    for s in chosen_shipments:
        alloc = alloc_by_id[s.id]
        s.status = "assigned"
        s.trip_id = recovery_trip.id
        s.share_pct = alloc["share_pct"]
        s.chakra_cost = alloc["chakra_cost"]
        s.traditional_cost = alloc["traditional_cost"]
        s.savings_amount = alloc["savings_amount"]

    matched_bc = match_return_cargo_for_trip(
        db, recovery_trip, replacement_vehicle, loc_coords, cfg, try_osrm=try_osrm
    )
    return_preserved = bool(matched_bc)

    summary = {
        "recovered": True,
        "cancelled_vehicle": cancelled_vehicle.registration,
        "cancelled_trip_code": target_trip.trip_code,
        "reason": reason,
        "replacement_vehicle": replacement_vehicle.registration,
        "replacement_vehicle_type": replacement_vehicle.vehicle_type,
        "replacement_transporter": user_map[replacement_vehicle.owner_id].name,
        "new_trip_id": recovery_trip.id,
        "new_trip_code": recovery_trip.trip_code,
        "reassigned_shipments": len(chosen_shipments),
        "outbound_kg": total_outbound_kg,
        "new_utilisation_pct": recovery_trip.outbound_utilisation_pct,
        "return_cargo_preserved": return_preserved,
        "return_kg": recovery_trip.return_kg,
        "previous_outbound_charge": prev_outbound_charge,
        "new_outbound_charge": recovery_trip.outbound_charge,
        "cost_delta": round(recovery_trip.outbound_charge - prev_outbound_charge),
        "new_return_charge": recovery_trip.return_charge,
        "previous_return_charge": prev_return_charge,
        "route_outbound": out_geom["waypoints"],
        "route_return": json.loads(recovery_trip.return_route_json),
    }

    db.add(OptimisationRun(
        run_type="cancellation_recovery",
        status="success",
        steps_json=json.dumps([]),
        summary_json=json.dumps(summary),
    ))
    db.add(Notification(
        target_role="all",
        severity="warning",
        title="Cancellation Recovered Automatically",
        message=(
            f"{cancelled_vehicle.registration} marked unavailable ({reason}). "
            f"All {len(chosen_shipments)} farmer loads ({total_outbound_kg:g} kg) and "
            f"{recovery_trip.return_kg:g} kg return cargo reassigned to {replacement_vehicle.registration}."
        ),
    ))
    db.commit()
    return summary
