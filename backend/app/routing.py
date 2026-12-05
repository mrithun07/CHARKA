"""Geographic distance matrix, OSRM routing client, and explicit fallback geometry."""
import math
import os
from typing import Dict, List, Tuple
import httpx

ROAD_WINDING_FACTOR = 1.3
ENABLE_OSRM = os.getenv("ENABLE_OSRM_ROUTING", "true").lower() in ("1", "true", "yes")
OSRM_BASE_URL = os.getenv("OSRM_BASE_URL", "https://router.project-osrm.org")

# In-memory route cache keyed by tuple of waypoint names to avoid repeated external calls.
_ROUTE_CACHE: Dict[Tuple[str, ...], dict] = {}


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Great-circle Haversine distance in kilometres."""
    r = 6371.0
    p = math.pi / 180.0
    dlat = (lat2 - lat1) * p
    dlng = (lng2 - lng1) * p
    a = (
        math.sin(dlat / 2.0) ** 2
        + math.cos(lat1 * p) * math.cos(lat2 * p) * math.sin(dlng / 2.0) ** 2
    )
    return 2.0 * r * math.asin(min(1.0, math.sqrt(a)))


def estimated_road_km(coord_a: Tuple[float, float], coord_b: Tuple[float, float]) -> float:
    """Fallback rural road distance using Haversine * 1.3 winding factor."""
    if coord_a == coord_b:
        return 0.0
    return round(haversine_km(coord_a[0], coord_a[1], coord_b[0], coord_b[1]) * ROAD_WINDING_FACTOR, 1)


def _fallback_segment_points(
    coord_a: Tuple[float, float], coord_b: Tuple[float, float], offset_sign: int = 1
) -> List[List[float]]:
    """Generate intermediate curved waypoints between two coordinates for clear map rendering."""
    lat1, lng1 = coord_a
    lat2, lng2 = coord_b
    if abs(lat1 - lat2) < 1e-6 and abs(lng1 - lng2) < 1e-6:
        return [[lat1, lng1]]
    mid_lat = (lat1 + lat2) / 2.0
    mid_lng = (lng1 + lng2) / 2.0
    dlat = lat2 - lat1
    dlng = lng2 - lng1
    curve = 0.08 * offset_sign
    ctrl_lat = mid_lat - dlng * curve
    ctrl_lng = mid_lng + dlat * curve
    pts: List[List[float]] = []
    steps = 10
    for i in range(steps + 1):
        t = i / steps
        # Quadratic Bezier interpolation
        lat = (1 - t) ** 2 * lat1 + 2 * (1 - t) * t * ctrl_lat + t ** 2 * lat2
        lng = (1 - t) ** 2 * lng1 + 2 * (1 - t) * t * ctrl_lng + t ** 2 * lng2
        pts.append([round(lat, 6), round(lng, 6)])
    return pts


def compute_route_geometry(
    waypoints: List[str],
    loc_coords: Dict[str, Tuple[float, float]],
    offset_sign: int = 1,
    try_osrm: bool = True,
) -> dict:
    """
    Compute route distance (km) and polyline coordinates [lat, lng] for ordered waypoints.
    Uses OSRM driving API when reachable, otherwise explicitly labels fallback Haversine * 1.3.
    """
    cleaned: List[str] = []
    for w in waypoints:
        if not cleaned or cleaned[-1] != w:
            cleaned.append(w)

    if len(cleaned) < 2:
        pts = [[loc_coords[cleaned[0]][0], loc_coords[cleaned[0]][1]]] if cleaned else []
        return {
            "waypoints": cleaned,
            "distance_km": 0.0,
            "polyline": pts,
            "routing_source": "simulated_fallback",
            "routing_note": "Single-point route (0.0 km)",
        }

    cache_key = tuple(cleaned) + (str(offset_sign),)
    if cache_key in _ROUTE_CACHE:
        return _ROUTE_CACHE[cache_key]

    if ENABLE_OSRM and try_osrm:
        coords_param = ";".join(f"{loc_coords[w][1]},{loc_coords[w][0]}" for w in cleaned)
        url = f"{OSRM_BASE_URL}/route/v1/driving/{coords_param}?overview=full&geometries=geojson"
        try:
            with httpx.Client(timeout=1.2) as client:
                resp = client.get(url)
            if resp.status_code == 200:
                payload = resp.json()
                routes = payload.get("routes") or []
                if routes:
                    best = routes[0]
                    dist_km = round(best["distance"] / 1000.0, 1)
                    # GeoJSON returns [lng, lat]; Leaflet expects [lat, lng]
                    poly = [[round(lat, 6), round(lng, 6)] for lng, lat in best["geometry"]["coordinates"]]
                    result = {
                        "waypoints": cleaned,
                        "distance_km": dist_km,
                        "polyline": poly,
                        "routing_source": "osrm",
                        "routing_note": "Live OpenStreetMap road routing via OSRM",
                    }
                    _ROUTE_CACHE[cache_key] = result
                    return result
        except Exception:
            pass

    # Explicit fallback when OSRM is disabled or unreachable
    total_km = 0.0
    polyline: List[List[float]] = []
    for idx, (a, b) in enumerate(zip(cleaned, cleaned[1:])):
        seg_km = estimated_road_km(loc_coords[a], loc_coords[b])
        total_km += seg_km
        seg_pts = _fallback_segment_points(loc_coords[a], loc_coords[b], offset_sign=offset_sign)
        if idx > 0 and seg_pts:
            seg_pts = seg_pts[1:]
        polyline.extend(seg_pts)

    result = {
        "waypoints": cleaned,
        "distance_km": round(total_km, 1),
        "polyline": polyline,
        "routing_source": "simulated_fallback",
        "routing_note": "Simulated rural road estimate (Haversine x 1.3 fallback; OSRM offline)",
    }
    _ROUTE_CACHE[cache_key] = result
    return result
