# CHAKRA — Intelligent Rural Freight Coordination System

> **Every trip should earn. Every kilometre should count.**  
> Tech4Bharat Hackathon 2026 · Problem Statement 5.3

CHAKRA connects **Farmers**, **Transporters**, and **Rural Businesses** into a single coordinated round-trip freight network: combining neighbouring farm harvests into shared outbound loads, assigning optimal vehicles with Google OR-Tools, pairing returning vehicles with rural business inbound supplies, and automatically recovering from vehicle cancellations.

---

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, React Router, Lucide React, Recharts, React Leaflet + OpenStreetMap
- **Backend:** Python 3.13, FastAPI, Pydantic, SQLAlchemy, SQLite (`backend/chakra.db`)
- **Optimisation & Routing:** Google OR-Tools (`pywrapcp.RoutingModel`), capacity-constrained First-Fit Decreasing pooling, transparent multi-factor vehicle scoring, proportional pricing engine, and OSRM road routing with explicit Haversine × 1.3 fallback

---

## Quick Start

### 1. Backend Setup
```bash
cd backend
python3.13 -m venv .venv
./.venv/bin/pip install -r requirements.txt
./.venv/bin/uvicorn app.main:app --reload --port 8000
```
The SQLite database `backend/chakra.db` is automatically created and seeded on startup.

### 2. Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
Open `http://127.0.0.1:5173` (or `http://localhost:5173`). Vite proxies `/api` requests directly to FastAPI on port `8000`.

### Single-Command Startup
```bash
chmod +x start.sh
./start.sh
```

---

## Environment Configuration

Optional `.env` templates are provided in:
- `backend/.env.example` (`DATABASE_URL`, `ENABLE_OSRM_ROUTING`, `OSRM_BASE_URL`, `CORS_ORIGINS`)
- `.env.example` (`VITE_API_BASE_URL`)

No credentials or external API keys are required to run the full system. If OSRM (`router.project-osrm.org`) is unreachable offline, CHAKRA automatically falls back to Haversine × 1.3 rural road estimates and clearly labels routes as simulated fallback.

---

## Demo Walkthrough

1. Open **Admin Command Centre** (`http://127.0.0.1:5173/admin`).
2. Inspect the seeded pending batch: **Ravi** (300 kg Tomatoes, Village A), **Selvam** (250 kg Onions, Village B), **Muthu** (200 kg Potatoes, Village C), **GreenGrow Agro** (500 kg Fertiliser return cargo), and vehicle **TN 37 AB 4821** (1,000 kg Mini truck).
3. Click **`RUN CHAKRA OPTIMISATION`** to watch the 8-step optimisation pipeline execute against SQLite + OR-Tools:
   - Pooled Cargo updates to **750 kg**
   - Vehicle Utilisation updates to **75%** on `TN 37 AB 4821`
   - Return Cargo matches **500 kg** Fertiliser for GreenGrow Agro
   - Individual proportional farmer costs & savings are computed and displayed
   - Solid green outbound route & dashed yellow-green return route render on the interactive Leaflet map
4. Switch portals in the dark forest-green sidebar:
   - **Farmer Portal (`/farmer`):** Inspect Ravi/Selvam/Muthu cost breakdowns or submit a new shipment via **FIND SHARED TRIP**.
   - **Transporter Portal (`/transporter`):** Manage fleet vehicles, accept/reject assigned trips, and inspect return cargo earnings.
   - **Business Portal (`/business`):** Request inbound supplies and book available returning vehicles.
   - **Analytics (`/admin/analytics`):** Inspect multi-month charts derived strictly from persisted SQLite trip records.
5. Click **Simulate Vehicle Cancellation & Recovery** to mark `TN 37 AB 4821` unavailable and automatically reassign all farmer & business loads to `TN 37 CD 7194`.
6. Click **`RESET DEMO`** at any time to restore the clean pre-optimisation state.

---

## Automated Tests

```bash
cd backend
./.venv/bin/pytest -v tests/test_chakra_api.py
```
