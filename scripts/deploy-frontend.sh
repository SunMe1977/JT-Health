#!/usr/bin/env bash
# Run on the Docker host. Uses existing E2E_THERAPEUT_USER/PASSWORD for the smoke login.
# Demo fallback credentials are defined in frontend/e2e/helpers.ts.
set -euo pipefail
PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_DIR"

(
  cd frontend
  NODE_ENV=test node node_modules/vitest/vitest.mjs run
)
# Serialize deployments on this checkout. A concurrent build must not change the rollback tag.
exec 9>"${TMPDIR:-/tmp}/jt-health-frontend-deploy.lock"
flock -n 9 || { echo 'Ein Frontend-Deployment läuft bereits.' >&2; exit 1; }
previous_container="$(docker compose ps -q frontend)"
previous_image=""
service_image=""
previous_version=""
if [ -n "$previous_container" ]; then
  previous_image="$(docker inspect --format '{{.Image}}' "$previous_container")"
  service_image="$(docker inspect --format '{{.Config.Image}}' "$previous_container")"
  previous_version="$(docker compose exec -T frontend cat /usr/share/nginx/html/version.json)"
  case "$service_image" in *@*|sha256:*) echo 'Rollback benötigt einen Image-Tag.' >&2; exit 1;; esac
  docker image tag "$previous_image" "jt-health-frontend:rollback-$(date +%Y%m%d%H%M%S)"
fi
rollback() {
  local original_status=$?
  trap - ERR
  if [ -n "$previous_image" ]; then
    echo 'Deployment fehlgeschlagen. Vorherige Frontendversion wird wiederhergestellt.' >&2
    if docker image tag "$previous_image" "$service_image" && docker compose up -d --no-deps --no-build --pull never frontend; then
      local recovered=false
      for attempt in $(seq 1 20); do
        if [ "$(curl --connect-timeout 3 --max-time 5 -fsS http://127.0.0.1:5173/version.json 2>/dev/null || true)" = "$previous_version" ]; then recovered=true; break; fi
        sleep 2
      done
      if [ "$recovered" = true ]; then echo 'Rollback erfolgreich: vorherige Version erreichbar.' >&2
      else echo 'ROLLBACK NICHT BESTÄTIGT: manuelle Prüfung erforderlich.' >&2; fi
    else echo 'ROLLBACK FEHLGESCHLAGEN: manuelle Wiederherstellung erforderlich.' >&2; fi
  else echo 'Keine vorherige Frontendversion für Rollback vorhanden.' >&2; fi
  exit "$original_status"
}
trap rollback ERR
docker compose build frontend
docker compose up -d --no-deps frontend
bash scripts/verify-frontend.sh
trap - ERR
