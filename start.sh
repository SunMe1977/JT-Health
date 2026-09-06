#!/usr/bin/env bash
# JT-Health Docker-Compose Start-Wrapper
# Best Practice: idempotent, ueber systemd via 'ExecStart' bzw. manuell nutzbar.
set -euo pipefail

PROJECT_DIR="/opt/JT-Health.diskraptor.com/JT-Health"
COMPOSE_FILE="${PROJECT_DIR}/compose.yaml"

# Env laden (falls nicht als systemd Umgebung gesetzt)
if [ ! -f "${PROJECT_DIR}/.env" ]; then
  echo "FEHLER: ${PROJECT_DIR}/.env fehlt. Bitte anlegen (siehe .env.example)." >&2
  exit 1
fi

cd "${PROJECT_DIR}"

echo "JT-Health: Starte Docker-Compose-Stack ..."
docker compose --file "${COMPOSE_FILE}" up -d --build

echo "JT-Health: Warte auf Services ..."
sleep 5

# Kurzer Zustandsbericht
docker compose --file "${COMPOSE_FILE}" ps

echo ""
echo "JT-Health laeuft:"
echo "  Frontend (nginx):  http://127.0.0.1:5173"
echo "  Backend  (Spring): http://127.0.0.1:8095"
echo "  DB (pg):           127.0.0.1:${DB_HOST_PORT:-5432} (nur lokal)"
