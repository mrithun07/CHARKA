#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "Starting CHAKRA Backend (FastAPI on :8000)..."
(
  cd "$ROOT_DIR/backend"
  ./.venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000
) &
BACKEND_PID=$!

echo "Starting CHAKRA Frontend (Vite on :5173)..."
(
  cd "$ROOT_DIR/frontend"
  npm run dev -- --host 127.0.0.1 --port 5173
) &
FRONTEND_PID=$!

cleanup() {
  echo ""
  echo "Stopping CHAKRA servers..."
  kill "$BACKEND_PID" "$FRONTEND_PID" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo ""
echo "CHAKRA is running:"
echo "  Web App:  http://127.0.0.1:5173"
echo "  API Docs: http://127.0.0.1:8000/docs"
echo ""
wait
