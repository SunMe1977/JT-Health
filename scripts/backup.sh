#!/usr/bin/env bash
# JT-Health Postgres-Backup (Custom-Format + Pruefsumme + Rotation)
#
# Nutzung:
#   ./scripts/backup.sh [Ziel-Verzeichnis]   (Default: ./backups)
#
# Umgebung (optional, Default in Klammern):
#   DB_USER (jthealth), DB_NAME (jthealth), BACKUP_KEEP_COUNT (14)
#   BACKUP_ENCRYPTION_PASSWORD (leer = unverschluesselt): AES-256-CBC (PBKDF2),
#     Dateiendung dann .dump.enc — Pflicht für Offsite-Ablage.
#   BACKUP_OFFSITE_DEST (leer = nur lokal): rsync-Ziel, z. B.
#     user@backup-host:/srv/jthealth/  (nach erfolgreichem Backup kopiert).
#
# Ablauf: pg_dump -Fc -> pg_restore --list (Integritaet) -> [Verschluesselung]
# -> SHA256-Sidecar -> [Offsite-Kopie] -> Rotation. Bei JEDEM Fehler:
# exit != 0, kein unvollstaendiges Backup bleibt liegen (Trap).
set -euo pipefail
umask 077
if [ "${PILOT_BACKUP_STRICT:-false}" = true ]; then
  : "${BACKUP_ENCRYPTION_PASSWORD:?Pilot backup encryption required}"
  : "${BACKUP_OFFSITE_DEST:?Pilot offsite destination required}"
  [[ "${BACKUP_OFFSITE_DEST}" =~ ^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+:.+ ]] || { echo "Pilot offsite destination must be user@remote-host:path" >&2; exit 2; }
  [ "${#BACKUP_ENCRYPTION_PASSWORD}" -ge 32 ] || { echo "Backup passphrase too short" >&2; exit 2; }
fi

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${REPO_ROOT}"

DB_USER="${DB_USER:-jthealth}"
DB_NAME="${DB_NAME:-jthealth}"
BACKUP_DIR="${1:-./backups}"
KEEP="${BACKUP_KEEP_COUNT:-14}"

mkdir -p "${BACKUP_DIR}"
STAMP="$(date +%Y%m%d-%H%M%S)-$$"
FILE="${BACKUP_DIR}/jthealth-${STAMP}.dump"
TMP="${FILE}.part"

cleanup() {
  rm -f "${TMP}" "${TMP}.sha256" "${TMP}.enc"
}
trap cleanup EXIT

echo "Schreibe Backup nach ${FILE} ..."
docker compose exec -T db pg_dump -U "${DB_USER}" -d "${DB_NAME}" -Fc > "${TMP}"

echo "Pruefe Integritaet (pg_restore --list) ..."
docker compose exec -T db pg_restore --list < "${TMP}" > /dev/null

if [ -n "${BACKUP_ENCRYPTION_PASSWORD:-}" ]; then
  echo "Verschluessele (AES-256-CBC, PBKDF2) ..."
  openssl enc -aes-256-cbc -pbkdf2 -pass env:BACKUP_ENCRYPTION_PASSWORD \
    -in "${TMP}" -out "${TMP}.enc"
  rm -f "${TMP}"
  mv "${TMP}.enc" "${FILE}.enc"
  FILE="${FILE}.enc"
else
  echo "WARNUNG: unverschluesseltes Backup (BACKUP_ENCRYPTION_PASSWORD nicht gesetzt)." >&2
  mv "${TMP}" "${FILE}"
fi
( cd "${BACKUP_DIR}" && sha256sum "$(basename "${FILE}")" > "$(basename "${FILE}").sha256" )
if [[ "${FILE}" == *.enc ]]; then "${PYTHON:-python3}" scripts/backup-auth.py sign "${FILE}"; fi
trap - EXIT

OFFSITE="${BACKUP_OFFSITE_DEST:-}"
if [ -n "${OFFSITE}" ]; then
  if [[ "${FILE}" != *.enc ]]; then
    echo "FEHLER: Offsite-Ablage verlangt Verschluesselung (BACKUP_ENCRYPTION_PASSWORD setzen)." >&2
    exit 1
  fi
  echo "Offsite-Kopie nach ${OFFSITE} ..."
  rsync -a --chmod=F600 "${FILE}" "${FILE}.sha256" "${FILE}.hmac" "${OFFSITE%/}/"
  touch "${BACKUP_DIR}/last-offsite-success"
fi

echo "Rotation: behalte die neuesten ${KEEP} Dumps ..."
ls -1t "${BACKUP_DIR}"/jthealth-*.dump* 2>/dev/null | grep -v -E '\.(sha256|hmac)$' | grep -v '\.part' | tail -n +"$((KEEP + 1))" | while read -r old; do
  rm -f "${old}" "${old}.sha256" "${old}.hmac"
  echo "  geloescht: ${old}"
done

echo "Backup OK: ${FILE}"
ls -lh "${FILE}" "${FILE}.sha256"
