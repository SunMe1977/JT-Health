# Entwicklung und Tests

[Dokumentation](README.md) · [Konfiguration](CONFIGURATION.md) · [Architektur](technical-architecture.md)

Für einen ersten Funktionstest genügt der [Docker-Schnellstart](../README.md#demo-lokal-starten). Diese
Anleitung beschreibt lokal gestartete Entwicklungsprozesse und die zugehörigen Prüfungen. Alle Beispiele
verwenden synthetische Daten.

## Voraussetzungen

| Werkzeug            | Vorgabe                                | Verwendung                                        |
| ------------------- | -------------------------------------- | ------------------------------------------------- |
| Git                 | Installiert                            | Checkout und Versionsnachweis                     |
| Docker / Compose v2 | Laufende Engine, `up --wait` verfügbar | Datenbank, vollständiger Stack und Testcontainers |
| Java                | JDK 21                                 | Backend über Maven Wrapper                        |
| Node.js / npm       | Node 22.x, npm mindestens 10           | Frontend; siehe `frontend/package.json`           |
| Python / Bash       | Für die jeweiligen Betriebsskripte     | Pilot-Prüfungen; Deploymentziel ist Linux         |
| Playwright Chromium | Nach `npm ci` installieren             | Browserprüfungen                                  |

## Arbeitsstand erfassen

```sh
git status --short
git branch --show-current
git log -1 --format="%h %ad %s" --date=iso-strict
```

Vorhandene lokale Änderungen erhalten. Ein sauberer Checkout ist Voraussetzung für einen Pilotrelease, nicht
für normale lokale Entwicklung. Ein lokaler Commit beweist weder einen Push noch einen Deploymentstand.

## Backend lokal und Datenbank in Docker

Zuerst `.env` wie im Schnellstart einrichten. Compose liest diese Datei zur Variablenersetzung; Maven
übernimmt sie **nicht automatisch** als Prozessumgebung.

```sh
docker compose up -d --wait db
```

In PowerShell die Werte für den lokalen Backendprozess setzen. `DB_PASSWORD` muss zum bereits initialisierten
Datenbankvolume passen. Platzhalter durch eigene lokale Werte ersetzen.

```powershell
$env:SPRING_PROFILES_ACTIVE = 'postgres,demo'
$env:DB_URL = 'jdbc:postgresql://localhost:5433/jthealth'
$env:DB_USERNAME = 'jthealth'
$env:DB_PASSWORD = '<Passwort-der-lokalen-Datenbank>'
$env:JWT_SECRET = '<eigener-zufaelliger-Wert-mit-mindestens-32-Zeichen>'
$env:AI_PROVIDER = 'mock'
$env:SERVER_PORT = '8095'
$env:SWAGGER_ENABLED = 'true'
Set-Location backend
.\mvnw.cmd spring-boot:run
```

Bash, ebenfalls vom Repository-Hauptverzeichnis aus:

```sh
export SPRING_PROFILES_ACTIVE=postgres,demo
export DB_URL=jdbc:postgresql://localhost:5433/jthealth
export DB_USERNAME=jthealth
export DB_PASSWORD='<Passwort-der-lokalen-Datenbank>'
export JWT_SECRET='<eigener-zufaelliger-Wert-mit-mindestens-32-Zeichen>'
export AI_PROVIDER=mock
export SERVER_PORT=8095
export SWAGGER_ENABLED=true
cd backend
./mvnw spring-boot:run
```

Bei abweichendem `DB_HOST_PORT` die JDBC-Adresse anpassen. Ein laufender Compose-Backendcontainer belegt 8095;
nicht gleichzeitig einen zweiten Prozess auf diesem Port starten. Ohne `SERVER_PORT` verwendet Spring 8080,
ohne `DB_URL` erwartet das Postgres-Profil 5432. Die Beispiele setzen beide Werte passend zur Demo.

Swagger ist dann unter <http://localhost:8095/swagger-ui.html> verfügbar. Diese Freischaltung ist nur für
lokale Entwicklung gedacht.

## Frontend mit Hot Reload

In einem zweiten Terminal:

```sh
cd frontend
npm ci
npm run dev
```

Vite startet auf 5173 und leitet `/api`, `/actuator` und `/healthz` standardmäßig an `http://localhost:8095`
weiter. Belegt der Compose-Frontendcontainer 5173, zuerst nur diesen Dienst stoppen oder einen anderen
Vite-Port verwenden.

Bei anderem Backendport `VITE_API_TARGET` vor dem Start setzen:

```powershell
$env:VITE_API_TARGET = 'http://localhost:8080'
npm run dev
```

```sh
VITE_API_TARGET=http://localhost:8080 npm run dev
```

Quelle: [vite.config.ts](../frontend/vite.config.ts). Eine zusätzliche Frontend-Origin muss in der
Backend-CORS-Konfiguration erlaubt sein. Für den Referenzanbieter und PDF/OCR den Compose-Weg der
[Integrationsanleitung](REFERENCE-PROVIDER.md) verwenden; Vites API-Proxy ersetzt dessen Dienste nicht.

## Prüfungen nach Änderungsumfang

| Änderung                           | Prüfung                                                          | Voraussetzung                                |
| ---------------------------------- | ---------------------------------------------------------------- | -------------------------------------------- |
| Backend-Fachlogik, Rechte oder API | Maven-Tests; bei Datenbankänderungen PostgreSQL-Testcontainers   | JDK 21, Docker                               |
| Frontend                           | Typecheck, Lint, Vitest und Build                                | Node 22 und Abhängigkeiten                   |
| Benutzerablauf                     | Betroffene Playwright-Suite, bei Bedarf vollständige E2E-Prüfung | Chromium; je Suite Stack oder simulierte API |
| Pilot-/Betriebsskripte             | `test-pilot-ops.py`, Deploymenttests                             | Python; Linux für Shell-Simulation           |
| Dokumentation                      | Links, Beispielpfade, Code-Defaults und `git diff --check`       | Kein Anwendungsstack nötig                   |

Backend aus `backend/`:

```powershell
.\mvnw.cmd -B clean test
```

```sh
./mvnw -B clean test
```

Frontend aus `frontend/`:

```sh
npm run typecheck
npm run lint
npm run test:unit
npm run build
npx playwright install chromium
npm run test:e2e
```

`npm run test:coverage` prüft zusätzlich Coverage-Grenzen. Playwright verwendet standardmäßig
`http://localhost:5173`, einen Worker und Desktop-/Mobilprojekte. `E2E_BASE_URL` überschreibt das Ziel. Die
normalen E2E-Tests können Daten schreiben: nur gegen einen dafür vorgesehenen synthetischen Stack laufen
lassen. Individuelle Testzugänge über `E2E_*` setzen; nicht in Git speichern.

Betriebsprüfungen aus dem Repository-Hauptverzeichnis:

```sh
python3 scripts/test-pilot-ops.py
python3 scripts/test-deploy-frontend.py
python3 reference-provider/test_provider.py
```

Der zweite Befehl benötigt Linux und simuliert Docker-Aufrufe. Die CI baut und prüft den PDF-/OCR-Container
gesondert: [ci.yml](../.github/workflows/ci.yml).

## Ergebnisse dokumentieren

Ein Nachweis nennt Commit, lokale Änderungen, Befehl, Datum, Umgebung und Ergebnis. Simulierte KI-Antworten
prüfen den Workflow, nicht die Qualität des gewählten Modells. Ein Healthcheck beweist keine klinische
Funktion, ein Scratch-Restore keinen vollständigen Ersatzserverbetrieb.

Vor einem Pilotrelease müssen CI und Security-Prüfungen für genau den Release-Commit erfolgreich sein.
[PILOT.md](PILOT.md) beschreibt die zusätzlichen Freigaben.
