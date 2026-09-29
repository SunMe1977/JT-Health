# JT Health — Technical Handover (QME Readiness Pass)

Stand: PoC/Demo-Handover. Markierung je Abschnitt: **IMPLEMENTED** (verifiziert),
**PARTIAL** (teilweise/Lücken dokumentiert), **FUTURE** (bewusst offen).

> Keine Compliance-Aussagen: Weder „GDPR compliant“ noch „MDR compliant“ noch
> „medical device certified“. Details siehe „Known Limitations“.

## 1. Architektur — IMPLEMENTED

- Monolith: Spring Boot Backend (`backend/`, Java) + Vite/React-Frontend
  (`frontend/`), PostgreSQL, Flyway-Migrationen (`V1..V18` + Demo-Seeds
  `db/demo` nur mit Profil `demo`/`test`). Keine Microservices, kein K8s-Zwang
  (Manifeste unter `kubernetes/` vorhanden, Compose unter `compose.yaml`).
- Schicht-Trennung wird per `ArchitectureTest` erzwungen (keine Zyklen,
  Patienten-API nur auf Application+Security, Admin-Interna gekapselt,
  Prompt-Inhalte serverseitig).
- Auth: stateless JWT im `HttpOnly`+`Secure`+`SameSite=Strict`-Cookie,
  Refresh-Rotation mit Reuse-Detection (`UserSession`), Revoked-JTI-Store,
  Rate-Limits (Auth, AI-Kosten), Origin-Check + Security-Header-Filter,
  `401 {"message":"Nicht angemeldet"}` ohne Details.

## 2. Authorization (RBAC + Overrides) — IMPLEMENTED

- Rollen `ADMIN/THERAPIST/MITARBEITER` (ein User = eine Rolle).
- 35 granulare `AppPermission`s (`user`-Paket), Matrix in `RolePermissions`,
  Auswertung ausschließlich `PermissionService` (`@PreAuthorize("@permissionService.
  has(authentication, T(...).X)")` — keine `hasRole`-Strings mehr im Code).
- Individuelle Overrides (`user_permission_override`, V18): Grant/Deny,
  Deny gewinnt; Principal lädt sie pro Request (sofort wirksam, kein Re-Login).
- Admin-UI: Benutzerliste (Overview-Cards, letzte Aktivität, effektive Anzahl),
  Detailseite (Granted/Denied/Inherited, Suche, Kategorien, Edit, Bulk mit
  Confirm, Dangerous-Dialog, Unsaved-Bar, Change Summary, Role-vs-User-Vergleich),
  Rollen-Tab (read-only Matrix). Katalog (`/api/admin/permissions/catalog`) ist
  Single Source of Truth der UI.
- Guards: Cross-Tenant 404, Self-Edit 400, sensible Rechte + Rollenwechsel nur
  mit `USER_ROLE_ASSIGN`, letzter ADMIN unkappbar. Audit: `USER_CREATED/UPDATED/
  ROLE_CHANGED/ENABLED/DISABLED/PASSWORD_RESET/CHANGED`, `USER_PERMISSION_GRANTED/
  REVOKED`, `CONSENT_UPDATED` — datensparsam (keine Passwörter/Tokens/Prompts/
  Patientendaten).
- Details: `docs/SECURITY-PERMISSIONS.md`.

## 3. Tenant Isolation — IMPLEMENTED

- `SecurityService.organisationId()` pro Request; Repositories ausschließlich
  mit `...AndOrganisationId(AndPatientId)`-Prädikaten (seit Polish auch
  `PatientCommunication`); `requireOrganisationUser` → 404 (kein Oracle);
  User-/Permission-APIs org-gefiltert; Async-Runs prüfen `organisationId`.
- Ausnahme per Design: Prompt-Katalog/Testfälle sind global (kein
  `organisation_id`) — nur ADMIN-verwaltet. Evaluations-`clearHistory` wirkt
  global (ADMIN-only). Bei echtem Multi-Tenant-Betrieb zu scoped Modellen
  migrieren (FUTURE).

## 4. Audit & Activity — IMPLEMENTED

- Append-only (`PUT/DELETE` → 405, zusätzlich `AUDIT_READ`-geschützt).
- THERAPIST/MITARBEITER: nur `my-activity` (eigene KI-Entwürfe, Freigaben,
  Logins — keine Modelle/Provider/IDs/fremde Events). ADMIN:
  organisationsweiter Log (Filter, Pagination). ADMIN ist von `my-activity`
  ausgeschlossen (403 per Design).
- `GlobalExceptionHandler`: generische 500 ohne Stacktrace, 401/403 generisch,
  Validierung 400 mit Feld-Details.

## 5. AI Architecture & Human-in-the-Loop — IMPLEMENTED (mit PARTIAL-Risiken)

- Provider-Auswahl `AI_PROVIDER` (`mock|deepseek|kilo`, Fail-fast bei
  unbekanntem Namen), Retry mit Backoff, secret-freies Fehler-Mapping,
  Timeouts (connect 10s / read 120s), Kosten-Rate-Limit pro Benutzer.
- Human-in-the-loop: Generierung erzeugt **immer nur DRAFT** (kein Dokument bei
  Provider-Fehler → 502, kein Partial); Freigabe/Ablehnung nur durch
  berechtigten Owner (+ADMIN-Bypass), atomare `DRAFT→APPROVED/REJECTED`-
  Transitionen (Doppel-Approve → 409); Kommunikation `DRAFT→APPROVED→SENT`
  analog inkl. Owner-Check; Reviewer bei Evaluations-Scores ist immer der Actor
  (kein Spoof-Feld).
- UI: „AI-generiert“-Badges, Prozess-Schritte Eingabe→Entwurf→Prüfung→Freigabe,
  `DocCompare` (Entwurf/Eingabe/Vergleich, Tastatur-Navigation), Modellnamen nur
  für `AI_PROVIDER_MANAGE` sichtbar; Fallback auf Mock nur wenn
  `AI_FALLBACK_TO_MOCK=true` (Prod-Default `false`, auditiert als
  `AI_FALLBACK_USED`).
- PARTIAL: Mock ist ohne Env der Default (`AI_PROVIDER:mock`) — Startup warnt
  laut (`AiProviderValidator` WARN); Fail-Stop nur mit `APP_ENV=production`
  (`ProductionGuard`: scheitert bei Demo-Profil, Mock, fehlendem Key,
  Demo-Secrets, ungeeigneten CORS-Origins; Demo/Dev bleiben tolerant).
  Produktion **muss** `APP_ENV=production` + `AI_PROVIDER=kilo` + Key
  setzen (siehe Configuration). Kein `@Version`-Locking (nicht nötig: atomare
  Status-Transitionen; `PromptVersion`-Races geloest: Inhalte verwendeter
  Versionen sind unveraenderbar, Content-Edits forken per Copy-on-Write,
  parallele Neuanlagen serialisiert per pessimistischem Lock + Retry in
  eigener Transaktion, vgl. `PromptAdminService`/`PromptVersioningTest`).

## 6. Database & Flyway — IMPLEMENTED

- V1..V18, `IF NOT EXISTS`-Stil wo sinnvoll, Unique-Constraints
  (`app_user.username`, `(user_id, permission)`), Indizes für Audit-Suche und
  Tenant-Filter. Keine destruktiven Migrationen; V18-Hinweis: Index auf
  `user_id` ist durch Unique abgedeckt (harmlos redundant), kein
  `ON DELETE CASCADE` (User werden deaktiviert, nicht gelöscht).
- H2 (`MODE=PostgreSQL`) für Tests, Postgres via Compose/K8s.

## 7. Testing — IMPLEMENTED (Zahlen Stand Handover)

- Backend 228 Tests grün (`mvnw test`, ohne Docker-`PostgresIntegrationTest`):
  RBAC-Matrix (~85 Fälle inkl. Tenant-404), Overrides (7), Architektur (7),
  Tenant-Isolation, Communication-Flows (+Owner), Data-Privacy (+Consent-Audit),
  Evaluations, Auth/Session/Security-Hardening, Actuator-Exposure.
- Frontend 86 Tests grün (`vitest run`) + `tsc -b` + `eslint --max-warnings 0` +
  Prettier-Check: Abilities/Nav/Rollen-Matrix, Permission-Helper (11),
  API/Refresh/Retry, Observability, Navigation.
- E2E (`roles.spec.ts`, inkl. Permission-Detail/Suche/Vergleich/Forbidden)
  braucht Docker-Stack (frontend:5173 + backend:8095) — in dieser Umgebung
  nicht ausführbar, vor Handover-Demo im CI/infra laufen lassen.

## 8. Deployment & Configuration — PARTIAL (Prod-Checkliste beachten)

- Compose-Default lädt Demo-Seeds (`postgres,demo`); Produktion **muss**
  `SPRING_PROFILES_ACTIVE=postgres` (ohne `demo`) setzen (K8s-Manifest tut das).
- Prod-Pflicht-Env: `JWT_SECRET` (lang, rotieren — `.env`-Demo-Wert nie
  übernehmen), `DB_PASSWORD`, `BOOTSTRAP_ADMIN_PASSWORD` (≥8, stark),
  `CORS_ALLOWED_ORIGINS` (nur öffentliche Domain — Compose-Default enthält
  localhost, K8s-Manifest setzt keins → localhost-Fallback!), `AI_PROVIDER=kilo`
  + `KILO_API_KEY`, `SWAGGER_ENABLED=false` lassen (Default aus; `true` wäre
  unauthentifiziert öffentlich).
- K8s-Probes `/actuator/health/liveness|readiness` sind `permitAll`
  (Backend-Fix im Polish); nur `health/info/prometheus` exponiert, `prometheus`
  erfordert Auth; `/actuator/env|beans` nicht gemappt (Test).
- `.env` liegt lokal mit echten Keys und ist per `.gitignore` (`*.env`, `*.zip`)
  nicht committet (verifiziert) — **Keys trotzdem rotieren**, falls sie je
  woanders hin kopiert wurden. `source.zip` im Root ist Build-Artefakt
  (gitignored).
- Keine Prometheus-Custom-Metrics mit Patient-/Prompt-Inhalten (kein Custom-Code;
  nur Starter + `metrics.tags.application`). Logs sind ECS-strukturiert;
  Audit-Details enthalten IDs/Referenzen (keine Inhalte).

## 9. UX-Stand (Polish) — IMPLEMENTED

- Dashboard: KPI-Cards mit Links, getrennte Fehler-States + Retry,
  `.table-scroll`-Wrapper, Skeletons/`ErrorPanel`/`EmptyState`-Muster.
- Patienten: Suche mit Debounce (250 ms) + Race-Guard, Pagination,
  Loading/Empty/Error, Form-Labels, „Synthetische Demo-Daten“-Hinweis.
- Patient-Detail: Tabs mit Roving-Tabindex/Pfeiltasten, Status-Badges,
  Zurück-Link, Termin-Tabelle scrollfähig.
- Dokumente: Badge-Klassen-Fix, `DocCompare` mit Tastatur-Navigation +
  `aria-controls`, Reject-Confirm-Modal, Approve nur für Owner/ADMIN (Backend).
- UserPermissions: responsive (flex-wrap, sticky Action-Bar, `table-scroll` im
  Vergleich), `window.confirm` durch Modal ersetzt, Placeholder-Kontrast
  `#64748b` (≥4.5:1).
- Verbleibende Inkonsistenzen (bewusst nicht angefasst): `btn-primary`-CSS-
  Klassen ungenutzt, `details.profile-menu` vs. `Modal`, Onboarding-Dismiss ohne
  Dialog — funktional, kein Security-Einfluss.

## 10. Known Limitations — PARTIAL/FUTURE

1. Prompt-Katalog/Testfälle global (kein Tenant-Scope) — ADMIN-only, per Design.
2. Kein `@Version`-Locking (atomare Transitionen decken Status-Wechsel ab).
3. `importCsv` erfordert `PATIENT_ARCHIVE` (mächtig für Bulk-Create) — Matrix-
   Entscheidung, dokumentiert.
4. `PUT /api/ai/models` = `AI_PROVIDER_MANAGE` (kein separates MODEL_MANAGE).
5. Demo-Seeds wirken real (Namen) — UI-Hinweise vorhanden (Brand „Demo“,
   DemoPlayer, Patienten-Hinweis), aber kein Wasserzeichen auf Dokumenten.
6. Read-Timeout 120s für KI-Requests (DoS-/Kostenfläche) — konfigurierbar.
7. E2E + Postgres-Integrationstest brauchen Docker (hier nicht gelaufen).

## 11. Future Work (Empfehlung: 3 nächste Schritte)

1. **E2E im CI grün bekommen** (Docker-Stack + `roles.spec.ts` inkl. neuer
   Permission-Flows) — schließt die einzige ungetestete Ebene über
   Demo-Workflow bis Approve/Audit/Admin.
2. **Tenant-Scope für Prompts/Evaluations** + `MODEL_MANAGE`/`IMPORT`-Split der
   Permissions, sobald mehr als ein Mandant produktiv arbeitet.
3. **Prod-Härtung operationalisieren**: Secret-Rotation + Startup-Fail bei
   Demo-Secrets unter `prod`-Profil, Mock-Guard als Fail-Stop, CORS-Env im
   K8s-Manifest, 120s-Timeout reviewen.
