# CHAKRA — Production Deployment Guide

This guide covers publishing **CHAKRA (Intelligent Rural Freight Coordination System)** publicly on the internet using **GitHub**, **Render** (FastAPI + OR-Tools + PostgreSQL), and **Vercel** (React + Vite + Tailwind SPA).

---

## 1. Architecture & Frameworks Overview

- **Frontend (`frontend/`)**: React 18, TypeScript, Vite 5, Tailwind CSS, React Router 6, React Leaflet, Recharts, Lucide React.
- **Backend (`backend/`)**: Python 3.13, FastAPI, Pydantic 2, SQLAlchemy 2, Google OR-Tools 9.15, `psycopg[binary]` (PostgreSQL driver) + SQLite fallback for local development.
- **Database**:
  - Local dev: SQLite (`backend/chakra.db`), auto-created & seeded on startup.
  - Cloud production (Render): Managed PostgreSQL (`DATABASE_URL` injected automatically via `render.yaml`), auto-initialized & seeded on first startup.

---

## 2. Environment Variables

### Backend (`backend/.env.example`)

| Variable | Required in Prod | Example Value | Purpose |
|---|---|---|---|
| `DATABASE_URL` | Yes (Render DB) | `postgresql://...` | Automatically injected by Render PostgreSQL; falls back to `sqlite:///./chakra.db` locally. |
| `FRONTEND_URL` | Recommended | `https://chakra-freight.vercel.app` | Primary Vercel frontend URL automatically added to FastAPI CORS allowlist. |
| `CORS_ORIGINS` | Optional | `http://localhost:5173,https://chakra-freight.vercel.app` | Comma-separated exact origins allowed by CORS. |
| `CORS_ORIGIN_REGEX` | Optional | `https://.*\.vercel\.app` | Allows Vercel preview URLs without manual updates. |
| `ENABLE_OSRM_ROUTING` | Optional (`true`) | `true` | Enables live OpenStreetMap OSRM driving geometry with automatic Haversine × 1.3 fallback. |
| `OSRM_BASE_URL` | Optional | `https://router.project-osrm.org` | Public OSRM routing endpoint. |
| `PYTHON_VERSION` | Yes on Render | `3.13.5` | Matches `backend/.python-version` for `ortools` and `psycopg` binary wheels. |

### Frontend (`frontend/.env.example`)

| Variable | Required in Prod | Example Value | Purpose |
|---|---|---|---|
| `VITE_API_BASE_URL` | Yes on Vercel | `https://chakra-backend.onrender.com/api` | Full URL of your Render backend `/api` endpoint (normalized automatically if `/api` is omitted). |

---

## 3. Step 1 — Push Project to GitHub

From `/Users/mrithun/Desktop/chakra`:

```bash
git init
git add .
git status   # Confirm .venv, node_modules, .env, and *.db are ignored
git commit -m "Prepare CHAKRA full-stack app for production deployment"
git branch -M main
```

Create a new empty repository on GitHub (for example `https://github.com/<your-username>/chakra`), then push:

```bash
git remote add origin https://github.com/<your-username>/chakra.git
git push -u origin main
```

---

## 4. Step 2 — Deploy Backend + PostgreSQL on Render

### Option A: One-Click Blueprint (`render.yaml` — Recommended)

1. Log in to [Render](https://dashboard.render.com).
2. Click **New +** → **Blueprint**.
3. Connect your GitHub account and select your `chakra` repository.
4. Render automatically reads `render.yaml` and provisions:
   - **`chakra-db`** (PostgreSQL Free database)
   - **`chakra-backend`** (Python 3.13.5 Web Service in `backend/`)
5. When prompted for **`FRONTEND_URL`**, enter a temporary placeholder like `https://chakra-freight.vercel.app` (you will update it with your exact Vercel URL after Step 3).
6. Click **Apply** and wait for the build to succeed.
7. Verify the live backend health check at:
   `https://<your-render-service>.onrender.com/api/health`
   Expected JSON: `{"status":"ok","service":"CHAKRA API"}`

### Option B: Manual Render Web Service

If configuring manually in Render:
- **Root Directory:** `backend`
- **Runtime:** Python 3 (`PYTHON_VERSION=3.13.5`)
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Health Check Path:** `/api/health`
- Create a Render PostgreSQL instance and copy its **Internal Database URL** into the `DATABASE_URL` environment variable on `chakra-backend`.

---

## 5. Step 3 — Deploy Frontend on Vercel

1. Log in to [Vercel](https://vercel.com/new).
2. Click **Add New…** → **Project** and import your `chakra` GitHub repository.
3. Configure **Build & Output Settings**:
   - **Root Directory:** `frontend` (click *Edit* and select `frontend`)
   - **Framework Preset:** `Vite` (auto-detected via `frontend/vercel.json`)
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Open **Environment Variables** and add:
   - **Name:** `VITE_API_BASE_URL`
   - **Value:** `https://<your-render-service>.onrender.com/api`
5. Click **Deploy**.
6. Note your assigned Vercel URL (e.g. `https://chakra-freight.vercel.app`).

*(Note: `frontend/vercel.json` includes SPA rewrite rules so deep links like `/admin/analytics`, `/farmer/book`, `/transporter/loads`, and `/business/book` reload cleanly without 404 errors.)*

---

## 6. Step 4 — Lock In Production CORS on Render

1. Return to Render → **`chakra-backend`** → **Environment**.
2. Set **`FRONTEND_URL`** to your exact Vercel production URL (e.g. `https://chakra-freight.vercel.app`, with no trailing slash).
3. Save changes (Render will redeploy `chakra-backend` automatically in ~30–60s).

---

## 7. Alternative Single-Container Deployment (Docker / Railway)

If you prefer hosting both the API and frontend together in one container, a multi-stage `Dockerfile` and `railway.toml` are also included at the repository root. FastAPI automatically serves `static/index.html` and `/assets` when built via `Dockerfile`.

---

## 8. Post-Deployment Verification Checklist

Once both services are live, open your Vercel URL and confirm:
1. **Initial Seed Loaded:** Admin Command Centre displays 3 pending farmer loads (`Ravi` 300 kg, `Selvam` 250 kg, `Muthu` 200 kg) and `GreenGrow Agro` 500 kg return request.
2. **Run Optimisation:** Click **`RUN CHAKRA OPTIMISATION`** → verify `750 kg` Pooled Cargo, `75%` Vehicle Utilisation (`TN 37 AB 4821`), `500 kg` Return Cargo, calculated Farmer Savings, and interactive OpenStreetMap routes.
3. **All Portals:** Switch between **Admin**, **Farmer**, **Transporter**, and **Business** portals and reload a sub-route (e.g. `/admin/analytics`) to verify Vercel SPA rewrites and PostgreSQL persistence.
4. **Cancellation Recovery & Reset:** Click **Simulate Vehicle Cancellation & Recovery** (`TN 37 AB 4821 → TN 37 CD 7194`), then click **`RESET DEMO`** to restore clean demo state.

*(Note: On Render's free tier, the backend container sleeps after 15 minutes of inactivity; the first request after sleep may take ~30–50 seconds to wake up.)*
