#!/usr/bin/env bash
# Run on the Docker host. Uses existing E2E_THERAPEUT_USER/PASSWORD for the smoke login.
# Demo fallback credentials are defined in frontend/e2e/helpers.ts.
set -euo pipefail
PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_DIR"

(
  cd frontend
  NODE_ENV=test node node_modules/vitest/vitest.mjs run src/components/VoiceInput.component.test.tsx src/components/NoteComposer.component.test.tsx src/components/MicrophoneTest.component.test.tsx src/components/WorkflowReliability.component.test.tsx src/components/DraftManager.component.test.tsx src/hooks/DraftPersistence.component.test.tsx
)
docker compose build frontend
docker compose up -d --no-deps frontend

bash scripts/verify-frontend.sh
