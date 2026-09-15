# JT-Health Demo/CI-Helfer (Linux/macOS, Git-Bash/WSL unter Windows).
# Windows-PowerShell ohne make: Befehle aus den Targets 1:1 uebernehmen.
BACKEND_HEALTH_URL ?= http://localhost:8095/actuator/health

.PHONY: demo-up demo-down demo-reset demo-logs test-backend build-frontend e2e

demo-up: ## Stack bauen + starten
	docker compose build
	docker compose up -d

demo-down: ## Stack stoppen (Volumes bleiben)
	docker compose down

demo-reset: ## VOLLSTAENDIG zuruecksetzen (inkl. DB-Volume, noetig nach Seed-Umbau)
	docker compose down -v
	docker compose build
	docker compose up -d
	@for i in $$(seq 1 90); do \
		if curl -sf $(BACKEND_HEALTH_URL) >/dev/null; then echo "Backend bereit"; exit 0; fi; \
		sleep 2; \
	done; \
	echo "Backend nicht erreichbar"; docker compose logs backend; exit 1

demo-logs: ## Backend/DB/Frontend-Logs (letzte 200 Zeilen)
	docker compose logs --no-color backend db frontend | tail -n 200

test-backend: ## Backend-Tests wie in CI (inkl. Testcontainers)
	cd backend && ./mvnw -B clean test

build-frontend: ## Frontend-Typecheck + Build wie in CI
	cd frontend && npm ci && npm run build

e2e: ## E2E gegen laufenden Stack (siehe demo-reset)
	cd frontend && npx playwright test
