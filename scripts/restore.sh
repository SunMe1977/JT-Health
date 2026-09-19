#!/usr/bin/env bash
# JT-Health Postgres-Restore mit Sicherheitsstufen.
#
# Nutzung:
#   ./scripts/restore.sh <dumpfile>            # Pruefmodus (Default, sicher):
#                                              # stellt in Scratch-DB "restorecheck"
#                                              # wieder her und vergleicht Kennzahlen.
#   ./scripts/restore.sh <dumpfile> --force    # ECHTER Restore in die
#                                              # Produktiv-DB (stoppt Backend,
#                                              # DROP + CREATE + pg_restore).
#                                              # Nur mit bestaetigtem Backup!
#
# Umgebung (optional): DB_USER (jthealth), DB_NAME (jthealth).
# Verschluesselte Dumps (*.dump.enc): BACKUP_ENCRYPTION_PASSWORD setzen.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${REPO_ROOT}"

DB_USER="${DB_USER:-jthealth}"
DB_NAME="${DB_NAME:-jthealth}"
DUMP="${1:-}"
FORCE="${2:-}"

if [ -z "${DUMP}" ] || [ ! -f "${DUMP}" ]; then
  echo "FEHLER: Dump-Datei angeben: ./scripts/restore.sh <dumpfile> [--force]" >&2
  exit 2
fi

if [ -f "${DUMP}.sha256" ]; then
  echo "Pruefe SHA256 ..."
  ( cd "$(dirname "${DUMP}")" && sha256sum -c "$(basename "${DUMP}").sha256" )
else
  echo "WARNUNG: keine .sha256-Datei gefunden - Integritaet ungeprueft." >&2
fi

if [[ "${DUMP}" == *.enc ]]; then
  if [ -z "${BACKUP_ENCRYPTION_PASSWORD:-}" ]; then
    echo "FEHLER: verschluesselter Dump - BACKUP_ENCRYPTION_PASSWORD setzen." >&2
    exit 2
  fi
  DECRYPTED="$(mktemp "${TMPDIR:-/tmp}/jthealth-restore-XXXXXX.dump")"
  trap 'rm -f "${DECRYPTED}"' EXIT
  echo "Entschluessele ..."
  openssl enc -d -aes-256-cbc -pbkdf2 -pass env:BACKUP_ENCRYPTION_PASSWORD \
    -in "${DUMP}" -out "${DECRYPTED}"
  DUMP="${DECRYPTED}"
fi

counts() {
  local db="$1"
  docker compose exec -T db psql -U "${DB_USER}" -d "${db}" -tAX -c \
    "SELECT s FROM (SELECT 'app_user:' || COUNT(*) AS s FROM app_user UNION ALL SELECT 'patient:' || COUNT(*) FROM patient UNION ALL SELECT 'audit_log:' || COUNT(*) FROM audit_log) t ORDER BY 1;"
}

if [ "${FORCE}" != "--force" ]; then
  echo "Pruefmodus: stelle in Scratch-DB 'restorecheck' wieder her ..."
  docker compose exec -T db psql -U "${DB_USER}" -d postgres -c "DROP DATABASE IF EXISTS restorecheck;" > /dev/null
  docker compose exec -T db psql -U "${DB_USER}" -d postgres -c "CREATE DATABASE restorecheck;" > /dev/null
  docker compose exec -T db pg_restore -U "${DB_USER}" -d restorecheck --no-owner --role="${DB_USER}" < "${DUMP}" > /dev/null
  echo "--- Kennzahlen Produktiv-DB (${DB_NAME}) ---"
  counts "${DB_NAME}"
  echo "--- Kennzahlen Restore (restorecheck) ---"
  counts restorecheck
  docker compose exec -T db psql -U "${DB_USER}" -d postgres -c "DROP DATABASE IF EXISTS restorecheck;" > /dev/null
  echo "Pruef-Restore OK (Scratch-DB wieder entfernt)."
  exit 0
fi

echo "ACHTUNG: echter Restore - Datenbank '${DB_NAME}' wird GELOESCHT und neu aufgebaut." >&2
echo "Weiter mit ENTER, Abbruch mit Strg+C ..." >&2
read -r _

echo "Stoppe Backend ..."
docker compose stop backend > /dev/null
trap 'docker compose start backend > /dev/null; rm -f "${DECRYPTED:-}"' EXIT

docker compose exec -T db psql -U "${DB_USER}" -d postgres -c "DROP DATABASE IF EXISTS \"${DB_NAME}\";" > /dev/null
docker compose exec -T db psql -U "${DB_USER}" -d postgres -c "CREATE DATABASE \"${DB_NAME}\";" > /dev/null
docker compose exec -T db pg_restore -U "${DB_USER}" -d "${DB_NAME}" --no-owner --role="${DB_USER}" < "${DUMP}" > /dev/null

echo "--- Kennzahlen nach Restore ---"
counts "${DB_NAME}"

docker compose start backend > /dev/null
trap - EXIT
echo "Warte auf Backend-Health ..."
for _ in $(seq 1 45); do
  if curl -sf http://localhost:8095/actuator/health > /dev/null 2>&1; then
    echo "Restore abgeschlossen, Backend bereit."
    exit 0
  fi
  sleep 2
done
echo "FEHLER: Backend meldet sich nicht - Logs pruefen: docker compose logs backend" >&2
exit 1
