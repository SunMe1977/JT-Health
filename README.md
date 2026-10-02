# JT Health

[![CI](https://github.com/SunMe1977/JT-Health/actions/workflows/ci.yml/badge.svg)](https://github.com/SunMe1977/JT-Health/actions/workflows/ci.yml)

Demo-Projekt: mandantenfähige Physio-Praxis-Software mit KI-gestützter Dokumentation (DeepSeek) und nachvollziehbarem Audit-Log.

> **PoC-Grenze:** Technischer Demo-Prototyp, keine produktionsreife
> Gesundheitsanwendung. Keine Konformitätsbehauptung (kein „MDR-konform",
> „DSGVO-konform", „zertifiziert", „anonymisiert", „Medizinprodukt").
> Ausschließlich synthetische Demo-Daten verwenden. Vor einem Pilotbetrieb sind
> Datenschutz-/AV-Verträge, Pseudonymisierung, Löschung, Backups, Secrets-Management,
> Monitoring, Penetrationstests und ein formaler Security-/DSGVO-Check erforderlich.

## Pilotkandidat

Die technische Pilotversion und ihre noch offenen Freigaben sind in [docs/PILOT.md](docs/PILOT.md) beschrieben. Sie verwendet einen separaten Stack und keine Kopie der Demo-Datenbank.

## Stack

| Bereich     | Technologie                                                     |
| ----------- | --------------------------------------------------------------- |
| Frontend    | React + Vite + TypeScript (`frontend/`)                         |
| Backend     | Java 21 + Spring Boot 3.5 (`backend/`)                          |
| Datenbank   | PostgreSQL 17                                                   |
| Migrationen | Flyway (`backend/src/main/resources/db/migration`)              |
| Security    | Spring Security, JWT                                            |
| AI          | Provider-Abstraktion (`mock`/`deepseek`/`kilo`), externe Provider nur via Backend |
| API-Doku    | OpenAPI/Swagger                                                 |
| Tests       | JUnit + Testcontainers                                          |
| E2E         | Playwright (`frontend/e2e/`)                                    |
| Deployment  | Docker Compose (`compose.yaml`)                                 |

## Schnellstart (Docker Compose)

```bash
copy .env.example .env      # Windows; Werte eintragen:
                            #   DB_PASSWORD (erzwingt compose.yaml), JWT_SECRET, KILO_API_KEY (oder DEEPSEEK_API_KEY)
docker compose up -d --build
```

- Frontend/UI: http://localhost:5173
- Backend API direkt: http://localhost:8095 (nur localhost gebunden)
- Swagger UI: http://localhost:8095/swagger-ui.html
- Postgres: 127.0.0.1 (Default-Port 5432, konfigurierbar via `DB_HOST_PORT`)

Ohne `KILO_API_KEY`/`DEEPSEEK_API_KEY` startet das Backend mit `AI_PROVIDER=mock`, damit die Demo
auch offline durchgespielt werden kann. Standard ist Kilo (OpenAI-kompatibles Gateway):

```dotenv
AI_PROVIDER=kilo
KILO_API_KEY=eyJhbGciOi...
# optional: KILO_BASE_URL=https://api.kilo.ai/api/gateway
# optional: KILO_MODEL=nvidia/nemotron-3-ultra-550b-a55b:free
# optional: KILO_MODELS=nvidia/nemotron-3-ultra-550b-a55b:free,stepfun/step-3.7-flash:free,poolside/laguna-s-2.1:free,poolside/laguna-xs-2.1:free,tencent/hy3:free,openrouter/free
# optional: KILO_FREE_ONLY=true
```

`KILO_MODELS` (Komma-Liste) bestimmt, welche Modelle die Selectboxen in Admin-UI
und Patientenseite anbieten; `KILO_MODEL` ist der Start-Standard. Mit
`KILO_FREE_ONLY=true` (Standard) werden nur Free-Modelle (`:free`/`/free`)
angeboten und serverseitig akzeptiert. Hinweis: NVIDIA-Free-Modelle laufen unter
Trial-Bedingungen – daher werden Eingaben pseudonymisiert übertragen (keine
Klarnamen) und die UI zeigt bei `nvidia/...`-Modellen einen Hinweis.
Die Admin-Auswahl lässt sich per
„Modell speichern" dauerhaft in der DB (`kilo_model_selection`) ablegen
(`PUT /api/ai/models`, nur ADMIN) und bleibt nach Reload erhalten – sie gilt
dann als Standard für Dokumentation und Regression. Die Auswahl wird pro
Aufruf an Generierung (`POST .../documents/generate`) und Regression
(`POST /api/admin/evaluations/run`) übergeben und serverseitig validiert
(unbekanntes Modell → 400). Lesbar via `GET /api/ai/models` (ADMIN/THERAPIST,
ohne Secrets).

DeepSeek ist als Fallback weiter konfigurierbar, die Credits sind derzeit jedoch aufgebraucht.
Ist `DEEPSEEK_CREDITS_EXHAUSTED=true` gesetzt, zeigt die Admin-UI bei DeepSeek eine Warnung
(inkl. Hinweis, wenn DeepSeek als `AI_PROVIDER` ausgewaehlt ist).

Der API-Key wird ausschließlich vom Backend verwendet und nie an das Frontend
ausgeliefert. `.env` ist in `.gitignore`.

## Demo-Konten

Rollen: `ADMIN`, `THERAPIST`, `MITARBEITER`. Die Zugangsdaten der Demo-Konten
(`admin`, `therapeut`, `mitarbeiter`) werden über Flyway-Migrationen gesetzt und
die E2E-Tests enthalten Demo-Passwörter. Diese Zugangsdaten sind ausschließlich
für lokale synthetische Tests gedacht und dürfen niemals produktiv verwendet
oder mit echten Patientendaten kombiniert werden.

## Datenbank-Profile: Demo-Seeds vs. Produktion

- `backend/src/main/resources/db/migration` — Schema + secrelose Referenzdaten
  (Prompt-Versionen, AI-Provider, Testfälle). Läuft **immer**.
- `backend/src/main/resources/db/demo` — Demo-Organisationen, Demo-Benutzer mit
  bekannten Passwörtern, synthetische Patienten/Termine/Dokumente. Läuft nur mit
  Spring-Profil `demo` (Versionen `V4_1`/`V6_1` sortieren sich hinter ihren
  Core-Pendants ein).
- Compose-Default ist `postgres` (keine Demo-Seeds). Lokal/demo: `SPRING_PROFILES_ACTIVE=postgres,demo`
  setzen (siehe `.env.example`). CI-E2E laeuft mit `postgres,demo`, der
  Prod-Profil-Smoke-Job mit `postgres`.
- **Produktion ohne Demo-Seeds:** `SPRING_PROFILES_ACTIVE=postgres` setzen und
  `BOOTSTRAP_ADMIN_PASSWORD` (min. 8 Zeichen, plus optional
  `BOOTSTRAP_ORG_NAME`/`BOOTSTRAP_ADMIN_USERNAME`) vergeben. Beim ersten Start
  mit leerer Benutzer-Tabelle legt der `AdminBootstrap` Organisation + Admin an
  (BCrypt-Hash, Audit-Eintrag `USER_CREATED`).

## Produktions-Start (Guard)

`APP_ENV=production` aktiviert die strikte Startprüfung (`ProductionGuard`):
Der Backend-Start bricht mit verständlicher Meldung ab bei Demo-Profil,
`AI_PROVIDER=mock`, fehlendem API-Key zum aktiven Provider, Demo-Secrets
(`JWT_SECRET`/`DB_PASSWORD`/`BOOTSTRAP_ADMIN_PASSWORD` mit Platzhalter- oder
Schwach-Werten) oder ungeeigneten `CORS_ALLOWED_ORIGINS` (nur https, kein
localhost/Wildcard). Ohne `APP_ENV=production` (Default `dev`) bleibt alles
tolerant — Demo und lokale Entwicklung funktionieren unverändert.

```bash
# Compose-Produktion (Overlay erzwingt postgres-Profil, Guard und https-CORS):
# .env mit DB_PASSWORD, JWT_SECRET (>=32 Zeichen), PSEUDONYM_SECRET (>=32 Zeichen),
# AI_PROVIDER=kilo|deepseek plus Key, CORS_ALLOWED_ORIGINS=https://<eigene-domain>,
# BOOTSTRAP_ADMIN_PASSWORD
docker compose -f compose.yaml -f compose.prod.yaml up -d --build
# Logs bei Abbruch: docker compose logs backend | grep "Produktions-Start"
```

Kubernetes setzt `APP_ENV=production` bereits im Beispiel-Deployment
(`kubernetes/backend.yaml`); `CORS_ALLOWED_ORIGINS` dort an die echte Domain
anpassen, Secrets befüllen (unveränderte `CHANGEME`-Werte lehnt der Guard ab).
- Einmalig nach diesem Umbau: lokale Dev-Volumes enthalten noch die alten
  Seeds an alter Stelle → `make demo-reset` (bzw. ohne make:
  `docker compose down -v && docker compose up -d --build`)
  (reine Demo-Daten, kein Verlust echten Inhalts).
- Hinweis Datensparsamkeit: Demo-Audit-Seeds (`V4_1`, `V6_1`) enthalten keine
  Patientenklarnamen mehr (ID-basierte Details). Bereits erzeugte lokale
  Dev-Volumes mit den alten Seed-Texten ebenfalls per `down -v` neu aufsetzen.

## Backup & Restore

Skripte (Linux-/Server-Ziel; Aufruf aus dem Repo-Root):

```bash
./scripts/backup.sh [Ziel-Verzeichnis]   # Default: ./backups (git-ignoriert)
./scripts/restore.sh <dumpfile>          # Pruefmodus: Restore in Scratch-DB + Kennzahlenvergleich
./scripts/restore.sh <dumpfile> --force  # ECHTER Restore (stoppt Backend, DROP/CREATE)
```

- Format: `pg_dump -Fc` (`jthealth-YYYYMMDD-HHMMSS.dump`) + SHA256-Sidecar,
  Integritätsprüfung via `pg_restore --list`, Rotation (Default: 14 neueste,
  `BACKUP_KEEP_COUNT`), DB/User via `DB_USER`/`DB_NAME` (Default jthealth).
- Verschlüsselung: mit `BACKUP_ENCRYPTION_PASSWORD` → AES-256-CBC (PBKDF2),
  Endung `.dump.enc` (Pflicht für Offsite). Ohne Passwort: Warnung, unverschlüsselt.
- Offsite: mit `BACKUP_OFFSITE_DEST` (rsync-Ziel) wird jedes Backup nach dem
  Schreiben kopiert — nur verschlüsselte Dumps erlaubt (Fail-fast ohne Passwort).
- Restore verifiziert am Stack: Kennzahlen Produktiv-DB vs. Restore identisch
  (`app_user`, `patient`, `audit_log`).
- Produktion: täglich per cron/systemd-Timer sichern, Restore quartalsweise
  im Pruefmodus testen und dokumentieren (Nachweis für QME/Zulassung).
  Hinweis: Windows-PowerShell verfälscht Binär-Pipes (`>` schreibt UTF-16) —
  Dumps dort nur container-seitig (`-f /tmp/...` + `docker cp`) erzeugen.

## Runbook: 502 auf /api (Backend down)

1. `docker compose ps` — läuft `jt-health-backend`? (Crash-Loop = Restart-Alter Sekunden)
2. `docker logs jt-health-backend | tail -30` — nach `FlywayValidateException` suchen
3. `curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8095/api/auth/me` —
   `401` = Backend lebt, `000`/Timeout = Backend tot
4. Bei Flyway-Fehler: Vorgehen nach `docs/MIGRATIONS.md` (Repair, kein Reset auf Prod)
5. Danach öffentlich prüfen: `https://jt-health.diskraptor.com/api/auth/me` muss `401`
   liefern (nicht 502); `/login` muss `200` liefern

Hinweis Host-Trennung: Auf dem Server laufen mehrere Stacks (u. a.
HermesClawZero mit eigenem Caddy auf `:8010`, Firefly, Postarmory).
`hc-sidecar-*`-Container und deren Configs gehören **nicht** zu JT-Health und
dürfen bei JT-Health-Eingriffen nicht verändert werden.

## Demo-Workflow

Sidebar-Navigation (rollenabhängig): Dashboard, Patienten, Termine, AI Dokumentation,
Audit Log, Administration. Therapeut öffnet Patienten → gibt Behandlungsnotizen ein →
„Dokumentationsentwurf erstellen“ → strukturierter Entwurf (mit Provider-/Modell-/Prompt-Nachweis) →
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
set JAVA_HOME=C:\Users\hansj\.jdk\jdk-21
set JWT_SECRET=ein-langes-lokales-test-secret-min-32-zeichen
.\mvnw.cmd spring-boot:run   # Standard-Port 8080; bei Konflikt SERVER_PORT=8081
```

`JWT_SECRET` ist bewusst ohne Default (fail-fast); ohne Umgebungsvariable startet
das Backend nicht. Für Tests ist ein Test-Secret in `application-test.yml` hinterlegt.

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

## Lieferumfang und Pilot-Grenzen

### Im technischen PoC enthalten

- Rollenbasierte Anmeldung mit Mandantenprüfung und dokumentierten Zugriffstests
- Patienten-, Termin- und Notizworkflow mit synthetischen Seed-Daten
- KI-Dokumentationsentwurf über serverseitige Prompt-Auswahl
- Fachliche Bearbeitung, Freigabe und Ablehnung mit Zustandsregeln
- Audit-Einträge für den Dokumentationsworkflow inklusive Modell- und Prompt-Metadaten
- Austauschbare `DocumentAiClient`-Implementierungen für Mock, DeepSeek und Kilo (Gateway, OpenAI-kompatibel)
- Serverseitig verwaltete Prompt-Versionen: Der JT-Health-Master-Prompt wird nur
  intern an die KI-Orchestrierung gereicht; die REST-API liefert ausschließlich
  Metadaten (Name/Version/Aktiv) und niemals den Prompt-Inhalt
- Flyway-Datenbankmigrationen, Docker-Compose-Startpunkt, OpenAPI und automatisierte Tests
- Benutzerverwaltung (Anlage, Rollen, Aktivierung, Passwort-Reset/Change) mit
  Audit-Einträgen plus Backend- und E2E-Tests
- Demo-Seeds per `demo`-Profil getrennt (`db/demo`); Produktion ohne Seeds plus
  Admin-Bootstrap (`BOOTSTRAP_ADMIN_PASSWORD`)
- Impressum/Datenschutz-Seiten (Vorlage, `frontend/src/legal.ts`) und
  Benutzerhandbuch (`docs/benutzerhandbuch.md`)
- Review-Drehbuch (`docs/REVIEW.md`), Restore-Protokoll (`docs/RESTORE-PROTOKOLL.md`),
  K8s-Beispiel (`kubernetes/`, s. `kubernetes/README.md`)

### Vor einem echten Praxispilot verbindlich zu ergänzen

- Datenschutzkonzept finalisieren inklusive AVV, EU-Datenresidenz, Löschung,
  Aufbewahrung und Betroffenenprozessen (Vorlage vorhanden, Betreiberdaten
  in `frontend/src/legal.ts` eintragen)
- Pseudonymisierung vor externen KI-Aufrufen sowie geprüfte Provider- und Modellfreigabe
- Sichere Secret-Verwaltung und Backup-Konzept mit Restore-Test
- Vollständiges Audit für Zugriffe, Administration und Exporte mit Aufbewahrungsschutz
- Prompt-/Workflow-Releaseprozess, Evaluationsdatensatz, Regressionstests und Freigabegates
- Patientenkommunikation mit fachlicher Freigabe und Vorlagen-/Zustimmungsverwaltung
- Integrationsadapter oder dokumentierte API-Verträge für die bestehende Praxissoftware
- Produktionsbetrieb mit TLS, zentralem Logging, Monitoring, Alarmierung, Restore-Test und Security-Test

---

## Security Architecture

- **Server-seitige Prompt-Orchestrierung:** Der JT-Health-Master-Prompt wird ausschliesslich im Backend verwaltet
  (PromptCatalog/dmin.api) und nur an die interne KI-Orchestrierung gereicht. Kein REST-Endpoint liefert den
  Prompt-Inhalt; die API stellt ausschliesslich Metadaten bereit (GET /api/admin/prompts: id/name/version/active/createdAt).
  ArchUnit-Regel promptContentIsServerSideOnly erzwingt dies (nur dmin und patient.application duerfen die Prompt-API nutzen).
- **Provider-Abstraktion:** DocumentAiClient (Mock/DeepSeek/Kilo) – Provider werden serverseitig ueber die .env gewaehlt.
  Vor externen KI-Aufrufen werden Patientendaten pseudonymisiert („anonymisierte Person") statt Klarname uebermittelt.
- **Mandanten-Isolation:** Jede Mandantentabelle traegt organisation_id; alle Queries sind tenant-scoped
  (indByIdAndOrganisationId(...)), Ressourcen anderer Mandanten liefern 404 (kein Existenz-Leak).
  Der Mandant wird ausschliesslich aus dem authentifizierten JWT-Prinzipal abgeleitet – nie aus dem Request-Body.
- **Rollen-Autorisierung:** Spring Security + Method-Security (@PreAuthorize), ergaenzt durch ABAC
  (@perm.isDocumentOwner, Statusregeln mit 409). Rollen: ADMIN, THERAPIST, MITARBEITER.
- **Audit-Trail:** Append-only (PUT/DELETE -> 405), tenant-scoped, mit Actor/User-ID, Action, Entitaets-Typ/-ID,
  Patienten-Referenz (nur `patient_id`, nie Klarname), Modell und Prompt-Version. Keine sensiblen Inhalte
  (Notizen, Klarnamen, Prompts, Keys) in Audit-Spalten oder API-Responses (Details sind ID-basiert,
  z. B. `patientId=…`; Tests: `SecurityHardeningTest`, `AuditLogServiceTest`). Feldmodell und Restrisiken
  (Aufbewahrung, Purge-Tombstone) siehe `docs/security-architecture.md` §3.
- **Human-in-the-Loop:** KI erzeugt ausschliesslich DRAFT; APPROVED erfordert explizite Freigabe durch
  Ersteller/Therapeut oder Admin.
- **Secrets-Management:** KILO_API_KEY, DEEPSEEK_API_KEY, JWT_SECRET, DB_PASSWORD nur aus Umgebung/.env. .env ist in
  .gitignore, .env.example enthaelt nur Platzhalter. API-Keys erscheinen in keinem Log oder Response.

## Tenant Isolation

Die Mandantenzugehoerigkeit wird serverseitig aus dem eingeloggten Benutzer abgeleitet (SecurityService.organisationId()).
Vom Client uebermittelte Mandanten-IDs werden nicht vertraut. Alle fachlichen Zugriffe pruefen explizit
entity.organisation == currentOrganisation; mandantenfremde oder unbekannte Ressourcen liefern **404**.
Beispiele: Mandant A kann Patienten/Dokumentation/Audit von Mandant B weder lesen, anlegen, freigeben noch ablehnen
(verifiziert in TenantIsolationTest und per Testcontainers-Postgres in PostgresIntegrationTest).

## AI Safety Model

- KI erzeugt **nur Entwuerfe** (DRAFT – fachliche Pruefung erforderlich).
- Ein APPROVED-Status ist ohne explizite menschliche Freigabe nicht erreichbar (State-Regel mit 409).
- REJECTED-Entwuerfe koennen nicht freigegeben werden.
- Pro Entwurf werden Provider, Modell und Prompt-Version gespeichert und im Audit dokumentiert.

## Automated Security Tests

- **Cross-Tenant:** TenantIsolationTest (H2) und PostgresIntegrationTest (Testcontainers PostgreSQL) –
  Cross-Tenant-Zugriffe auf Patienten, Dokumente, Freigaben und Audit liefern 404/403.
- **Rollen:** RbacMatrixTest (alle Rollen x Endpoints) und DocumentAccessPolicyTest (Owner/Admin/State-409).
- **Prompt-Exposure:** AdminApiSecurityTest (Metadaten, kein content, keine Keys), ArchUnit promptContentIsServerSideOnly.
- **Audit:** AiDocumentationFlowTest (AI_DOCUMENT_GENERATED/DOCUMENT_APPROVED/DOCUMENT_REJECTED),
  Append-only-Checks, Tenant-Scoping.
- **Human-in-the-Loop:** DocumentAccessPolicyTest, AiDocumentationFlowTest.
- **Login/Validierung:** AuthApiTest, RateLimitApiTest (Bucket4j), AuthRateLimitFilterTest.
- **Header/CORS/Exposure:** SecurityHeadersTest, ActuatorExposureTest, SwaggerEnabledTest.
- **E2E:** rontend/e2e/workflow.spec.ts + 
oles.spec.ts (Playwright).

## JT Health Requirement Coverage

| Customer Requirement          | Implementation                                             | Test                                                        |
| ----------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------- |
| Roles and permissions         | Spring Security RBAC + ABAC (@PreAuthorize, perm)       | RbacMatrixTest, DocumentAccessPolicyTest                |
| Hidden master prompt          | Server-side PromptCatalog, Metadaten-API ohne Content     | AdminApiSecurityTest, ArchUnit promptContentIsServerSideOnly |
| Provider abstraction          | DocumentAiClient (Mock/DeepSeek/Kilo), Registry                | AiDocumentationFlowTest (Mock deterministisch)            |
| Multi-tenancy                 | Tenant-scoped Repositories (organisation_id)              | TenantIsolationTest, PostgresIntegrationTest            |
| Audit logging                 | Append-only AuditLogListener via Events                  | AiDocumentationFlowTest, TenantIsolationTest            |
| Prompt versioning             | PromptVersion-Entity, gespeichert je Dokument            | AiDocumentationFlowTest (promptVersion-Assertions)        |
| Human approval                | DRAFT -> APPROVED, 409-State-Regeln                      | DocumentAccessPolicyTest, AiDocumentationFlowTest, E2E   |
| API readiness                 | REST/OpenAPI (springdoc), einheitliches ApiError          | AuthApiTest, API-Integrationstests                        |
| Deployment                    | Docker Compose (db/backend/frontend)                        | dokumentiert (Quickstart), CI-Workflow                      |

---

## Produktmerkmale (alle 8 Roadmap-Bereiche, ohne Microservices)

1. **Prompt-Versionierung & Testing** – PromptVersion + Test-Case-Registry (3 synthetische Faelle), automatische
   Regression (Struktur-Marker) + manueller Score. API: GET/POST /api/admin/evaluations/**, PUT .../{id}/score.
   Admin-UI zeigt Regression/Score sowie je Testfall Meldung (Eingabe), erwartete Marker und Vorschlag (KI-Output).
   Bei FAIL werden die fehlenden Marker angezeigt; ein FAIL kann nach Modellwechsel mit Begründung als
   gültig übernommen werden (ACCEPTED, `PUT /api/admin/evaluations/{id}/accept`). Die erwarteten
   Marker je Testfall sind dauerhaft anpassbar (`PUT /api/admin/evaluations/test-cases/{id}`),
   damit folgende Läufe mit der neuen Struktur bestehen. Eine ACCEPTED-Freigabe wird automatisch auf
   Folgeläufe übertragen, solange Testfall, Prompt-Version, Modell und Output identisch sind –
   nur echte Änderungen (z. B. nach KI-/Modellwechsel) brauchen neues Review. Der Master-Prompt bleibt serverseitig (ArchUnit-geschuetzt).
2. **Datenschutz & EU** – Pseudonymisierungs-Modus (AI_PSEUDONYMIZATION_MODE, Default ANONYMIZE),
   Mandanten-Consent (external_ai_consent; ohne Freigabe kein externer Provider → 403 bzw. Mock),
   DELETE /api/patients/{id} bzw. POST /api/patients/{id}/purge-data (Hard-Delete inkl. Audit-Tombstone PATIENT_PURGED),
   Datenresidenz-Hinweis, Audit-Retention-Property (AUDIT_RETENTION_DAYS).
3. **Integrationen** – Integration Studio unter `/integrations`: mandantengetrennte Sandbox für
   Kalender, Telefonie, Zahlungen und Transport, widerrufbare API-Zugänge, Webhook-Outbox,
   FHIR-R4-Textaustausch und separates Patientenportal. Externe Anbieter/SMART bleiben unverbunden.
   Der globale `WEBHOOK_URL`-Versand ist durch die Outbox ersetzt.
   Funktionsgrenzen und API-Verträge: [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md).
4. **Infrastruktur** – Beigaben: kubernetes/backend.yaml (Rolling-Update, Probes, Resource-Limits, Secrets-Refs),
   scripts/backup.sh (pg_dump-Custom-Format, optionale Verschlüsselung und HMAC, Restore-Prüfung). Load-Tests/Monitoring-Stack fuer Produktion vorgesehen.
5. **Patientenkommunikation** – Freigegebene Doku → KI-Zusammenfassung (DRAFT) → Freigabe → Versand
   (Delivery MOCK) → Audit COMMUNICATION_SENT. UI im Patientenscreen.
6. **Observability** – ECS-JSON-Logs (Boot logging.structured), MDC 
equestId/	enantId/userId/username,
   Request-ID-Header, differenzierte KI-Fehler (429 Rate-Limit mit Retry-Hinweis, 504 Timeout,
   502 mit Ursache), Retry mit Backoff bei transienten KI-Fehlern, optionaler Mock-Fallback (AI_FALLBACK_TO_MOCK).
7. **Performance/Caching** – Caffeine (spring.cache.type=caffeine, 5 min) fuer PromptCatalog.
8. **Security-Hardening** – Security-Header (X-Frame-Options DENY, nosniff, CSP, Referrer-Policy, HSTS),
    stateless Cookie-JWT (kein Spring-CSRF-Token; CSRF-Schutz via SameSite=Strict + OriginValidationFilter,
    siehe `docs/security-architecture.md` §2), Tenant-Scoping, Rollen/ABAC, Rate-Limit, Append-only-Audit.
    API-Versionierung unter /api/v1 ist implementiert.
