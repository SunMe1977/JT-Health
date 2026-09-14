#!/usr/bin/env bash
# JT-Health Postgres-Backup (Custom-Format + Pruefsumme + Rotation)
#
# Nutzung:
#   ./scripts/backup.sh [Ziel-Verzeichnis]   (Default: ./backups)
#
# Umgebung (optional, Default in Klammern):
#   DB_USER (jthealth), DB_NAME (jthealth), BACKUP_KEEP_COUNT (14)
#
# Ablauf: pg_dump -Fc -> pg_restore --list (Integritaet) -> SHA256-Sidecar ->
# Rotation (aelteste Dumps loeschen). Bei JEDEM Fehler: exit != 0, kein
# unvollstaendiges Backup bleibt liegen (Trap).
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${REPO_ROOT}"

DB_USER="${DB_USER:-jthealth}"
DB_NAME="${DB_NAME:-jthealth}"
BACKUP_DIR="${1:-./backups}"
KEEP="${BACKUP_KEEP_COUNT:-14}"

mkdir -p "${BACKUP_DIR}"
STAMP="$(date +%Y%m%d-%H%M%S)"
FILE="${BACKUP_DIR}/jthealth-${STAMP}.dump"
TMP="${FILE}.part"

cleanup() {
  rm -f "${TMP}" "${TMP}.sha256"
}
trap cleanup EXIT

echo "Schreibe Backup nach ${FILE} ..."
docker compose exec -T db pg_dump -U "${DB_USER}" -d "${DB_NAME}" -Fc > "${TMP}"

echo "Pruefe Integritaet (pg_restore --list) ..."
docker compose exec -T db pg_restore --list < "${TMP}" > /dev/null

mv "${TMP}" "${FILE}"
( cd "${BACKUP_DIR}" && sha256sum "$(basename "${FILE}")" > "$(basename "${FILE}").sha256" )
trap - EXIT

echo "Rotation: behalte die neuesten ${KEEP} Dumps ..."
ls -1t "${BACKUP_DIR}"/jthealth-*.dump 2>/dev/null | tail -n +"$((KEEP + 1))" | while read -r old; do
  rm -f "${old}" "${old}.sha256"
  echo "  geloescht: ${old}"
done

echo "Backup OK: ${FILE}"
ls -lh "${FILE}" "${FILE}.sha256"
