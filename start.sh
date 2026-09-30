#!/usr/bin/env bash
# JT-Health Docker-Compose Start-Wrapper
# Best Practice: idempotent, ueber systemd via 'ExecStart' bzw. manuell nutzbar.
#
# Nutzung:
#   ./start.sh                  # normaler Start (Build + Up + Health-Check)
#   ./start.sh --repair-flyway  # EINMALIGER Flyway-Repair ohne Datenverlust,
#                               # wenn das Backend nach einem Seed-Umbau mit
#                               # "Migration checksum mismatch" nicht startet.
#                               # KEIN Ersatz fuer Backups (scripts/backup.sh)!
#   ./start.sh --help           # diese Hilfe
set -euo pipefail

PROJECT_DIR="/opt/JT-Health.diskraptor.com/JT-Health"
COMPOSE_FILE="${PROJECT_DIR}/compose.yaml"
BACKEND_HEALTH_URL="http://127.0.0.1:8095/actuator/health"

REPAIR="false"

usage() {
  sed -n '2,/^set -euo/p' "$0" | grep '^#' | sed 's/^# \{0,1\}//'
}

for arg in "$@"; do
  case "${arg}" in
    --repair-flyway)
      REPAIR="true"
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "FEHLER: unbekannte Option '${arg}'. Siehe --help." >&2
      exit 2
      ;;
  esac
done

# Env laden (falls nicht als systemd Umgebung gesetzt)
if [ ! -f "${PROJECT_DIR}/.env" ]; then
  echo "FEHLER: ${PROJECT_DIR}/.env fehlt. Bitte anlegen (siehe .env.example)." >&2
  exit 1
fi

cd "${PROJECT_DIR}"

if [ "${REPAIR}" = "true" ]; then
  echo "JT-Health: REPAIR-MODUS (einmalig, ohne Datenverlust) ..."
  echo "  Flyway korrigiert Pruefsummen bereits angewendeter, danach"
  echo "  geaenderter Migrationen und migriert anschliessend normal."
  echo "  Das Flag gilt NUR fuer diesen Start (nicht in .env gespeichert)."
  export FLYWAY_REPAIR="true"
fi

echo "JT-Health: Starte Docker-Compose-Stack ..."
docker compose --file "${COMPOSE_FILE}" up -d --build

echo "JT-Health: Warte auf Backend-Health ..."
READY="false"
for _ in $(seq 1 90); do
  if curl -sf "${BACKEND_HEALTH_URL}" | grep -q '"status":"UP"'; then
    READY="true"
    break
  fi
  sleep 2
done

# Kurzer Zustandsbericht
docker compose --file "${COMPOSE_FILE}" ps

if [ "${READY}" != "true" ]; then
  echo ""
  echo "FEHLER: Backend meldet sich nicht (kein UP auf ${BACKEND_HEALTH_URL})." >&2
  echo "Diagnose:" >&2
  echo "  docker compose --file \"${COMPOSE_FILE}\" logs backend --tail=60" >&2
echo "Faelle:" >&2
echo "  - 'Migration checksum mismatch' -> ./start.sh --repair-flyway" >&2
echo "    (Daten bleiben erhalten; KEIN 'down -v' - das loescht die DB!)" >&2
echo "  - 'Produktions-Start abgebrochen' -> .env pruefen (APP_ENV=production" >&2
echo "    verlangt echten Provider+Key, starke Secrets, https-CORS ohne localhost)." >&2
echo "  - Falsches DB_PASSWORD bei existierendem Volume -> Passwort in .env" >&2
echo "    korrigieren (Aenderungen gelten nur fuer NEUE Volumes)." >&2
  exit 1
fi

echo ""
bash "${PROJECT_DIR}/scripts/verify-frontend.sh"
echo "JT-Health laeuft:"
echo "  Frontend (nginx):  http://127.0.0.1:5173"
echo "  Backend  (Spring): http://127.0.0.1:8095"
echo "  DB (pg):           127.0.0.1:${DB_HOST_PORT:-5432} (nur lokal)"
if [ "${REPAIR}" = "true" ]; then
  echo "Repair abgeschlossen. Naechste Starts wieder normal ohne Flag."
fi
