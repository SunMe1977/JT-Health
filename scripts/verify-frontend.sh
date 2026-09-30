#!/usr/bin/env bash
set -euo pipefail
PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_DIR"
READY=false
for attempt in $(seq 1 30); do
  if curl --connect-timeout 3 --max-time 5 -fsS http://127.0.0.1:5173/version.json >/dev/null; then READY=true; break; fi
  sleep 2
done
if [ "$READY" != true ]; then echo 'Frontend nach Deployment nicht erreichbar.' >&2; exit 1; fi
EXPECTED_APP_VERSION="$(docker compose exec -T frontend cat /usr/share/nginx/html/version.json | node -e 'let data="";process.stdin.on("data",part=>data+=part);process.stdin.on("end",()=>process.stdout.write(JSON.parse(data).version))')"
export EXPECTED_APP_VERSION
cd frontend
NODE_ENV=test node node_modules/@playwright/test/cli.js test e2e/workflow-smoke.spec.ts e2e/poc-workflow.spec.ts
if [ -n "${PUBLIC_BASE_URL:-}" ]; then
  case "$PUBLIC_BASE_URL" in https://*) ;; *) echo 'PUBLIC_BASE_URL muss HTTPS verwenden.' >&2; exit 1;; esac
  curl --connect-timeout 5 --max-time 15 -fsS "${PUBLIC_BASE_URL%/}/version.json" | node -e 'let data="";process.stdin.on("data",p=>data+=p);process.stdin.on("end",()=>{if(JSON.parse(data).version!==process.env.EXPECTED_APP_VERSION)process.exit(1)})'
  E2E_BASE_URL="$PUBLIC_BASE_URL" NODE_ENV=test node node_modules/@playwright/test/cli.js test e2e/workflow-smoke.spec.ts --grep '@deploy'
else
  echo 'Öffentliche HTTPS-Prüfung nicht ausgeführt: PUBLIC_BASE_URL ist nicht gesetzt.'
fi
echo "Frontend bereit und geprüft: $EXPECTED_APP_VERSION"
