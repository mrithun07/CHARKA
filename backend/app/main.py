"""FastAPI application entrypoint for CHAKRA Intelligent Rural Freight Coordination System."""
import os
from contextlib import asynccontextmanager
from pathlib import Path
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

load_dotenv()

from .database import Base, SessionLocal, engine
from .routers import analytics, business, dashboard, optimisation, shipments, users, vehicles
from .seed import seed_database


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="CHAKRA — Intelligent Rural Freight Coordination System",
    version="1.0.0",
    description="Backend API for round-trip shipment pooling, OR-Tools route optimisation, return cargo matching, pricing and cancellation recovery.",
    lifespan=lifespan,
)

_raw_origins = os.getenv("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
cors_origins = [origin.strip().rstrip("/") for origin in _raw_origins.split(",") if origin.strip()]
_frontend_url = os.getenv("FRONTEND_URL", "").strip().rstrip("/")
if _frontend_url and _frontend_url not in cors_origins:
    cors_origins.append(_frontend_url)
_cors_regex = os.getenv("CORS_ORIGIN_REGEX", "").strip() or None
_allow_creds = "*" not in cors_origins

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_origin_regex=_cors_regex,
    allow_credentials=_allow_creds,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(dashboard.router)
app.include_router(shipments.router)
app.include_router(vehicles.router)
app.include_router(optimisation.router)
app.include_router(business.router)
app.include_router(analytics.router)
app.include_router(users.router)


@app.get("/api/health")
def health_check():
    return {"status": "ok", "service": "CHAKRA API"}


# Serve built React SPA when packaged in single-container cloud deployments
_BASE_DIR = Path(__file__).resolve().parent.parent
_STATIC_CANDIDATES = [
    _BASE_DIR / "static",
    _BASE_DIR.parent / "frontend" / "dist",
]
_STATIC_DIR = next((p for p in _STATIC_CANDIDATES if (p / "index.html").is_file()), None)

if _STATIC_DIR is not None:
    _ASSETS_DIR = _STATIC_DIR / "assets"
    if _ASSETS_DIR.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_ASSETS_DIR)), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str):
        if full_path.startswith("api/") or full_path == "api":
            raise HTTPException(status_code=404, detail="Not found")
        candidate = (_STATIC_DIR / full_path).resolve()
        if full_path and candidate.is_file() and _STATIC_DIR.resolve() in candidate.parents:
            return FileResponse(str(candidate))
        return FileResponse(str(_STATIC_DIR / "index.html"))
else:
    @app.get("/", include_in_schema=False)
    def root_status():
        return {
            "service": "CHAKRA — Intelligent Rural Freight Coordination API",
            "status": "ok",
            "health": "/api/health",
            "docs": "/docs",
        }
