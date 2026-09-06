# JT Health

[![CI](https://github.com/SunMe1977/JT-Health/actions/workflows/ci.yml/badge.svg)](https://github.com/SunMe1977/JT-Health/actions/workflows/ci.yml)

Demo-Projekt: mandantenfähige Physio-Praxis-Software mit KI-gestützter Dokumentation (DeepSeek) und nachvollziehbarem Audit-Log.

## Stack

| Bereich     | Technologie                                                     |
| ----------- | --------------------------------------------------------------- |
| Frontend    | React + Vite + TypeScript (`frontend/`)                         |
| Backend     | Java 21 + Spring Boot 3.5 (`backend/`)                          |
| Datenbank   | PostgreSQL 17                                                   |
| Migrationen | Flyway (`backend/src/main/resources/db/migration`)              |
| Security    | Spring Security, JWT                                            |
| AI          | Provider-Abstraktion (`mock`/`deepseek`), DeepSeek nur via Backend |
| API-Doku    | OpenAPI/Swagger                                                 |
| Tests       | JUnit + Testcontainers                                          |
| E2E         | Playwright (`frontend/e2e/`)                                    |
| Deployment  | Docker Compose (`compose.yaml`)                                 |

## Schnellstart (Docker Compose)

```bash
copy .env.example .env      # Windows; Werte eintragen:
                            #   DB_PASSWORD (erzwingt compose.yaml), JWT_SECRET, optional DEEPSEEK_API_KEY
docker compose up -d --build
```

- Frontend/UI: http://localhost:5173
- Backend API direkt: http://localhost:8095 (nur localhost gebunden)
- Swagger UI: http://localhost:8095/swagger-ui.html
- Postgres: 127.0.0.1 (Default-Port 5432, konfigurierbar via `DB_HOST_PORT`)

Ohne `DEEPSEEK_API_KEY` startet das Backend mit `AI_PROVIDER=mock`, damit die Demo
auch offline durchgespielt werden kann. Für echtes DeepSeek in der `.env` setzen:

```dotenv
AI_PROVIDER=deepseek
DEEPSEEK_API_KEY=sk-...
```

Der API-Key wird ausschließlich vom Backend verwendet und nie an das Frontend
ausgeliefert. `.env` ist in `.gitignore`.

## Demo-Konten

Rollen: `ADMIN`, `THERAPIST`, `MITARBEITER`. Die Zugangsdaten der Demo-Konten
(`admin`, `therapeut`, `mitarbeiter`) werden über Flyway-Migrationen gesetzt und
sind nicht Teil dieses Repos.

## Demo-Workflow

Therapeut öffnet Patienten → gibt Behandlungsnotizen ein →
„Dokumentationsentwurf erstellen“ → strukturierter Entwurf (DeepSeek) →
Bearbeiten / Freigeben / Ablehnen → Eintrag im Audit-Log
(Wer, wann, welches Modell, welche Prompt-Version, Freigabestatus).

## Lokale Entwicklung

Datenbank starten:

```bash
docker compose up -d db
```

Backend (Java 21 + Maven Wrapper):

```bash
cd backend
set JAVA_HOME=C:\Program Files\Eclipse Adoptium\jdk-21.0.12.101-hotspot
.\mvnw.cmd spring-boot:run   # Standard-Port 8080; bei Konflikt SERVER_PORT=8081
```

Frontend:

```bash
cd frontend
npm install
npm run dev                  # http://localhost:5173, Proxy auf Backend :8081
```

## Tests

```bash
# Backend: Unit-/Integrationstests (inkl. Testcontainers, benötigt Docker)
cd backend
.\mvnw.cmd test

# E2E (Backend + Frontend laufen lassen)
cd frontend
npx playwright test
```
