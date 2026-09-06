#!/usr/bin/env bash
# JT-Health Postgres Backup + Restore-Hinweis (Demo-Automation)
# Nutzung:   ./scripts/backup.sh <Ziel-Verzeichnis>   (Default: ./backups)
# Restore:   gunzip -c backups/jthealth-YYYYMMDD-HHMMSS.sql.gz | docker exec -i jt-health-postgres psql -U jthealth -d jthealth
set -euo pipefail

BACKUP_DIR="${1:-./backups}"
mkdir -p "${BACKUP_DIR}"
STAMP="$(date +%Y%m%d-%H%M%S)"
FILE="${BACKUP_DIR}/jthealth-${STAMP}.sql.gz"

docker compose exec -T db pg_dump -U jthealth -d jthealth | gzip > "${FILE}"
echo "Backup geschrieben: ${FILE}"
ls -lh "${FILE}"
