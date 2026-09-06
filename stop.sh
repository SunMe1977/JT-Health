#!/usr/bin/env bash
# JT-Health Docker-Compose Stop-Wrapper
set -euo pipefail

PROJECT_DIR="/opt/JT-Health.diskraptor.com/JT-Health"
COMPOSE_FILE="${PROJECT_DIR}/compose.yaml"

cd "${PROJECT_DIR}"
echo "JT-Health: Stoppe Docker-Compose-Stack ..."
docker compose --file "${COMPOSE_FILE}" down
echo "JT-Health: gestoppt."
