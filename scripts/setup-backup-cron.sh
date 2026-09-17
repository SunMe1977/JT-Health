#!/usr/bin/env bash
# JT-Health: Cronjob fuer taegliche Postgres-Dumps einrichten.
#
# Nutzung (auf dem Server, als Docker-berechtigter User, z. B. root):
#   ./scripts/setup-backup-cron.sh install [--time "0 3 * * *"] [--dir DIR] [--keep N]
#   ./scripts/setup-backup-cron.sh show
#   ./scripts/setup-backup-cron.sh remove
#
# Defaults: taeglich 03:00 Uhr, DIR=<repo>/backups, keep=14 Dumps (Rotation
# in scripts/backup.sh). Dumps landen ausserhalb von git (backups/ ist
# ignoriert). Log: <DIR>/backup-cron.log.
#
# Hinweis: Der Dump laeuft nur, wenn der Stack zu dem Zeitpunkt laeuft
# (docker compose exec db). Bei gestopptem Stack steht der Fehler im Log.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
BACKUP_SCRIPT="${REPO_ROOT}/scripts/backup.sh"
MARKER="# JT-Health pg-backup"

SCHEDULE="0 3 * * *"
BACKUP_DIR="${REPO_ROOT}/backups"
KEEP="14"

usage() {
  sed -n '2,/^set -euo/p' "$0" | grep '^#' | sed 's/^# \{0,1\}//'
  exit "${1:-0}"
}

cron_line() {
  printf '%s cd %s && BACKUP_KEEP_COUNT=%s ./scripts/backup.sh %s >> %s/backup-cron.log 2>&1 %s\n' \
    "${SCHEDULE}" "${REPO_ROOT}" "${KEEP}" "${BACKUP_DIR}" "${BACKUP_DIR}" "${MARKER}"
}

current_crontab() {
  crontab -l 2>/dev/null || true
}

cmd_show() {
  local found
  found="$(current_crontab | grep -F "${MARKER}" || true)"
  if [ -z "${found}" ]; then
    echo "Kein JT-Health-Backup-Cronjob installiert."
  else
    echo "${found}"
  fi
}

cmd_remove() {
  local rest
  rest="$(current_crontab | grep -v -F "${MARKER}" || true)"
  if [ "${rest}" = "$(current_crontab)" ]; then
    echo "Nichts zu entfernen (kein JT-Health-Backup-Cronjob gefunden)."
    return 0
  fi
  printf '%s\n' "${rest}" | crontab -
  echo "JT-Health-Backup-Cronjob entfernt."
}

cmd_install() {
  command -v crontab >/dev/null || { echo "FEHLER: 'crontab' nicht gefunden (z. B. apt install cron)." >&2; exit 1; }
  command -v docker >/dev/null || echo "WARNUNG: 'docker' nicht im PATH - Cronjob wird fehlschlagen." >&2
  [ -x "${BACKUP_SCRIPT}" ] || { echo "FEHLER: ${BACKUP_SCRIPT} fehlt/nicht ausfuehrbar." >&2; exit 1; }
  if [ "$(echo "${SCHEDULE}" | awk '{print NF}')" -ne 5 ]; then
    echo "FEHLER: --time braucht 5 Felder (Minute Stunde Tag Monat Wochentag), war: '${SCHEDULE}'." >&2
    exit 2
  fi
  if ! [[ "${KEEP}" =~ ^[0-9]+$ ]] || [ "${KEEP}" -lt 1 ]; then
    echo "FEHLER: --keep muss eine Zahl >= 1 sein, war: '${KEEP}'." >&2
    exit 2
  fi

  chmod +x "${BACKUP_SCRIPT}"
  mkdir -p "${BACKUP_DIR}"
  local rest line
  rest="$(current_crontab | grep -v -F "${MARKER}" || true)"
  line="$(cron_line)"
  if [ -z "${rest}" ]; then
    printf '%s\n' "${line}" | crontab -
  else
    printf '%s\n%s\n' "${rest}" "${line}" | crontab -
  fi
  echo "Installiert:"
  echo "  ${line}"
  echo "Dumps: ${BACKUP_DIR}/jthealth-<datum>.dump (+ .sha256), Log: ${BACKUP_DIR}/backup-cron.log"
  echo "Testlauf (sofort, ohne Cron abwarten): BACKUP_KEEP_COUNT=${KEEP} ${BACKUP_SCRIPT} ${BACKUP_DIR}"
}

CMD="${1:-}"
case "${CMD}" in
  install)
    shift
    while [ "$#" -gt 0 ]; do
      case "$1" in
        --time) SCHEDULE="$2"; shift 2 ;;
        --dir) BACKUP_DIR="$2"; shift 2 ;;
        --keep) KEEP="$2"; shift 2 ;;
        -h|--help) usage 0 ;;
        *) echo "FEHLER: unbekannte Option '$1'." >&2; exit 2 ;;
      esac
    done
    cmd_install
    ;;
  show)
    cmd_show
    ;;
  remove)
    cmd_remove
    ;;
  -h|--help|"")
    usage 0
    ;;
  *)
    echo "FEHLER: unbekannter Befehl '${CMD}'." >&2
    usage 2
    ;;
esac
