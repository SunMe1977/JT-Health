#!/usr/bin/env bash
# Explicit demo-only rollout. Call only after successful CI/security for this exact commit.
# Never use this helper for the clinical pilot or production profile.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
expected="${1:?Expected 40-character tested commit required}"
[[ "$expected" =~ ^[0-9a-f]{40}$ ]] || exit 2
test "$(git rev-parse HEAD)" = "$expected"
test -z "$(git status --porcelain)"
exec 9>/tmp/jt-health-reference-deploy.lock
flock -n 9 || { echo 'Another reference deployment is active'; exit 1; }
docker inspect jt-health-backend --format '{{json .Config.Env}}' | python3 -c 'import json,sys; env=dict(x.split("=",1) for x in json.load(sys.stdin)); assert "demo" in env.get("SPRING_PROFILES_ACTIVE","").split(","), "Only an existing demo stack is allowed"; assert env.get("PILOT_ENABLED", "false") != "true", "Pilot deployments need the pilot release procedure"'
python3 - <<'PY'
import os,secrets
from pathlib import Path
p=Path('.env.integrations')
if not p.exists():
    fd=os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(fd,'w') as f:
        f.write('REFERENCE_PROVIDER_KEY='+secrets.token_hex(40)+'\nDOCUMENT_WORKER_KEY='+secrets.token_hex(40)+'\nPUBLIC_BASE_URL=https://jt-health.diskraptor.com\n')
if p.stat().st_mode & 0o077: raise SystemExit('Integration env must be owner-readable only')
PY
compose=(docker compose -p jt-health --env-file .env --env-file .env.integrations -f compose.yaml -f compose.integrations.yaml)
"${compose[@]}" config --quiet
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
release="backups/reference-$stamp"
mkdir -p "$release"
docker inspect jt-health-backend jt-health-frontend --format '{{.Name}} {{.Image}}' > "$release/previous-images.txt"
python3 - "$release" <<'PY'
import json,sys
from pathlib import Path
p=Path(sys.argv[1]);services={}
for line in (p/'previous-images.txt').read_text().splitlines():
    name,image=line.split();service='backend' if name.endswith('backend') else 'frontend';services[service]={'image':image,'pull_policy':'never'}
(p/'rollback.json').write_text(json.dumps({'services':services}))
PY
# Build while the current demo is still serving requests.
"${compose[@]}" build backend frontend reference-provider document-worker
docker compose -p jt-health -f compose.yaml exec -T db pg_dump -U jthealth -d jthealth -Fc > "$release/pre-migration.dump"
docker compose -p jt-health -f compose.yaml exec -T db pg_restore --list < "$release/pre-migration.dump" > /dev/null
sha256sum "$release/pre-migration.dump" > "$release/pre-migration.dump.sha256"
printf '%s\n' "$expected" > "$release/commit"
rollback() {
  result=$?
  trap - ERR
  echo "Deployment failed. Restoring previous application images; database backup retained at $release."
  if "${compose[@]}" -f "$release/rollback.json" up -d --no-deps --no-build --wait --wait-timeout 180 backend frontend; then
    echo 'Previous application health restored. Database was not destructively restored.'
  else
    echo 'ROLLBACK NEEDS OPERATOR REVIEW. Do not restore the database over newer writes without review.' >&2
  fi
  exit "$result"
}
trap rollback ERR
"${compose[@]}" up -d --no-deps --no-build --wait --wait-timeout 240 backend frontend reference-provider document-worker
curl --fail --silent --show-error --max-time 10 https://jt-health.diskraptor.com/healthz >/dev/null
curl --fail --silent --show-error --max-time 10 https://jt-health.diskraptor.com/reference-provider/health | python3 -c 'import json,sys; x=json.load(sys.stdin); assert x["ready"] and x["mode"]=="REFERENCE_SIMULATION"'
trap - ERR
echo "Reference demo deployment healthy: $expected. Backup and previous image IDs: $release"
