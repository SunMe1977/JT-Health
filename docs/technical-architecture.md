# JT Health — Technische Architektur (PoC-Stand)

Stand: 2026-09-15. Technischer PoC, **kein Medizinprodukt**, keine Zertifizierung,
keine Konformitätsaussage (kein „MDR-/DSGVO-konform“).

## 1. Systemüberblick

Modularer Monolith (keine Microservices):

```
Browser (React/Vite/TS, nginx) ──same-origin /api──▶ Spring Boot 3.5 (Java 21)
                                                            │ Flyway
                                                            ▼
                                                      PostgreSQL 17
                                                            │
Externe KI (Kilo Gateway / DeepSeek, OpenAI-kompatibel) ◀──┘ nur via Backend
```

| Bereich | Technik |
|---|---|
| Frontend | React + Vite + TypeScript (`frontend/`), nginx-Proxy `/api → backend:8080` |
| Backend | Java 21, Spring Boot 3.5, Spring Security, JPA/Hibernate (`backend/`) |
| DB | PostgreSQL 17, Flyway (`db/migration` = Schema+Referenz; `db/demo` = nur Profil `demo`) |
| KI | Provider-Abstraktion `DocumentAiClient`: `mock` / `deepseek` / `kilo` |
| API-Doku | springdoc OpenAPI (Default **aus**: `SWAGGER_ENABLED=false`) |
| Tests | JUnit 5 + H2 + Testcontainers (Postgres), ArchUnit, Playwright-E2E |
| Deploy | Docker Compose (`compose.yaml`); K8s-Beispiel `kubernetes/` (Backend/Frontend/Postgres, Ingress-TLS, NetworkPolicy, HPA, Secrets-Template; s. `kubernetes/README.md`, Grenzen s. §8) |

Paketstruktur: `api` (REST) → `application` (Services/Transaktionen) → `domain`
(Entities/Repositories) + `infrastructure/config/security/ai/admin/audit`.

## 2. Authentifizierung / Autorisierung

- Login `POST /api/auth/login` (AuthenticationManager + BCrypt) setzt zwei
  **HttpOnly-Cookies**: `jthealth_access` (JWT, 10 Min, `Path=/`) und
  `jthealth_refresh` (opaque 256-bit, SHA-256-Hash in `user_session`, 7 Tage,
  `Path=/api/auth`). Beide `Secure`, `SameSite=Strict`.
- JWT: HS256, `iss`/`aud`-geprüft, `JWT_SECRET` ohne Default (fail-fast).
  **Nur Cookie-Lesung** — kein `Authorization: Bearer`-Fallback (bewusst entfernt,
  schützt den HttpOnly-Vorteil).
- Refresh: Rotation (alt widerrufen + neu ausstellen). **Reuse-Erkennung**: Wird ein
  bereits rotiertes/abgelaufenes Token erneut vorgelegt, werden **alle aktiven
  Sitzungen des Benutzers** in eigener Transaktion widerrufen (Diebstahl-Annahme).
- Logout widerruft Refresh + löscht Cookies. Passwortwechsel/-reset widerruft alle
  Sitzungen (`SessionRevocationListener`).
- CSRF: `SameSite=Strict` **plus** `OriginValidationFilter` — zustandsändernde
  Requests mit fremdem `Origin`/`Referer` → 403 (Defense-in-depth, falls SameSite
  je Operator gelockert würde). Kein Token-Roundtrip nötig (Frontend nutzt
  `fetch(..., {credentials: 'same-origin'})`, kein CSRF-Header).
- Rollen: `ADMIN`, `THERAPIST`, `MITARBEITER` — Spring Method Security
  (`@PreAuthorize`) + ABAC (`@perm.isDocumentOwner`: Therapeut nur eigene DRAFTs;
  ADMIN-Bypass). Frontend spiegelt Rollen via CASL (reine UX, keine Sicherheitsgrenze).
- Rate-Limit: `RateLimitStore`-Seam mit zwei Filtern — `AuthRateLimitFilter`
  (`POST /api/auth/login|refresh|password`, je eigener Bucket, Default 10/Min) und
  `AiCostRateLimitFilter` (KI-Generierung, CSV-Import, Evaluationsläufe, Default 30/Min,
  429 statt teurer Provider-Calls). Schlüssel = `request.getRemoteAddr()` bzw. Benutzer
  (Proxy-Header werden **ignoriert**, da fälschbar). Speicher per
  `RATELIMIT_STORE`: `memory` (Default, Bucket4j, Single-Instanz) oder `redis`
  (Fixed Window, clusterweit; Compose-Service `redis`, HPA > 1 erst damit).
- CORS: explizite Origins (`CORS_ALLOWED_ORIGINS`), explizite Header, `allowCredentials=true`.
- Header: `nosniff`, `DENY`, `no-referrer`, gehärtete CSP (`frame-ancestors 'none'` …),
  `COOP same-origin`, `CORP same-origin`, `no-store`, HSTS (wirkt nur unter HTTPS).

## 3. Mandantentrennung

- Jede Fach-Tabelle trägt `organisation_id`; `organisationId` stammt **immer** aus
  dem JWT-Prinzipal (`SecurityService`), nie aus Body/Pfad.
- Zugriffe via `findByIdAndOrganisationId(...)`; fremde/unbekannte Ressourcen → **404**
  (kein Existenz-Leak). Bedingte Updates (`WHERE status=:from AND org …`) sichern
  Zustandsmaschinen gegen Races (Doppel-Freigabe → 409).
- Ausnahme (global, bewusst): `ai_provider`, `kilo_model_selection` (eine Zeile
  `id=1`) — nur ADMIN; keine Mandantendaten darin.
- `prompt_version`, `prompt_test_case`, `prompt_evaluation` sind seit V22/V23
  strikt je Organisation getrennt (`organisation_id`; Eindeutigkeit von
  Name/Version bzw. Test-Key je Organisation). Migration: Originale bei der
  ältesten nutzenden Organisation, Klone + Verweis-Remap für mitnutzende
  Organisationen; Frischinstallationen provisionieren die Grundausstattung per
  Event (`OrganisationProvisionedEvent`). Fremde IDs liefern 404, `clearHistory`
  löscht nur eigene Einträge.
- CSV-Import: max. 100 KB / 1000 Zeilen, Feldlängen validiert.

## 4. KI-Architektur / Human-in-the-Loop

- Fluss: `Eingabe → KI-Generierung → DRAFT → menschliche Prüfung/Edits → Freigabe`.
  Freigabe/Ablehnung nur `THERAPIST`/`ADMIN` (+ Owner-Regel); `APPROVED` ist ohne
  explizite Aktion unerreichbar (DB-bedingte Transition `DRAFT→APPROVED`, sonst 409;
  `REJECTED` kann nie freigegeben werden). Kommunikation zusätzlich: nur aus
  `APPROVED`-Doku, `DRAFT→APPROVED→SENT` (Versand derzeit `Delivery=MOCK`).
- Provenienz je Dokument: `ai_provider`, `ai_model`, `prompt_version_id` (+ Label in
  API/Audit), `created_by`/`approved_by`, Zeitstempel. Master-Prompt **nie** in
  Responses (nur Metadaten; ArchUnit-Regel `promptContentIsServerSideOnly`).
- Externe Aufrufe laufen **außerhalb** der DB-Transaktion (kurze prepare/persist-Tx).
- Consent: `organisation.external_ai_consent` (Default FALSE). Externer Provider ohne
  Consent → **403** (Dokumentation **und** Kommunikation — kein stiller Mock-Downgrade).
- Pseudonymisierung (`Pseudonymizer`, Modus `ANONYMIZE`): stabile
  Patientenreferenz (`PT-` plus 32 Hex-Zeichen, HMAC-SHA256 mit
  `PSEUDONYM_SECRET`, Organisations-ID in der Eingabe), Freitext-Scrubbing
  (Namenskombinationen/-varianten inkl. Umlautschreibweisen, Adressen, Telefon,
  E-Mail, SVNR, IBAN, Geburtsdatum; Messwerte bleiben erhalten).
  **Ausdrücklich KEINE Anonymisierung** (s. Security-Doku §3):
  Best-Effort-Pseudonymisierung, mit DB-Zugriff re-identifizierbar.
  Rotation per Secret-Wechsel (Bestand bleibt unverändert).
- Fallback: `AI_FALLBACK_TO_MOCK`, Default **false**. `true` nur explizit (Demo-Profil,
  Tests). Bei Ausfall ohne Fallback → 502 (sichtbar statt stiller Mock-Entwürfe).
  Fallback-Einsatz ist in Daten (`ai_provider=mock`) + Audit (`AI_FALLBACK_USED`)
  erkennbar. 4xx (u. a. 403 ohne Consent) fallen **nie** auf Mock zurück.

## 5. Audit-Architektur

- Events (`AuditEvent`) → `AuditLogListener` → `audit_log` (Tenant, Actor/User-ID,
  Aktion, Entity-Typ/-ID, Patient-ID, Modell, Prompt-Label, ID-basiertes Detail).
- **Keine** Gesundheitsinhalte, Notizen, Prompts, Keys oder Klarnamen im Audit.
  Patientenbezug nur als `patient_id` (API-Feld `patientId`); Details sind
  ID-basiert. Eine frühere Klarnamen-Rehydrierung im Audit-Service wurde entfernt.
- API-seitig append-only (`PUT`/`DELETE` → 405), tenant-scoped lesbar
  (`ADMIN`/`THERAPIST`). Aktionen u. a.: LOGIN, USER_*, PATIENT_CREATED/PURGE,
  AI_DOCUMENT_GENERATED, AI_FALLBACK_USED, DOCUMENT_APPROVED/REJECTED,
  COMMUNICATION_GENERATED/SENT.
- Lese-API zweigeteilt: `GET /api/audit` (ohne Parameter, JSON-Array,
  Kompatibilitaet z.B. Dashboard-Widget) und paginierte Variante
  (`?page=&size=` + optional `q=`/`action=`, Envelope mit `content`,
  `totalElements`, `totalPages`). Die paginierte Suche laeuft ohne Fetch-Join
  (kein In-Memory-Paging), `size` ist auf 200 gedeckelt.
- Gleiches Muster fuer `GET /api/patients` (`?page=&size=` + optional `q=`
  ueber Vor-/Nachname, generischer `PageResponse`-Envelope, Default 24, Cap
  200; zweistufig: ID-Seite, dann Fetch der Seite). Patientenliste und
  Schnellsuche laufen serverseitig. Bereits gedeckelt und daher nicht
  paginiert: Dashboard-Termine (90-Tage-Fenster), offene Entwuerfe (Top 20),
  Admin-Listen, patientengebundene Detail-Listen.
- Purge löscht Fachdaten in FK-sicherer Reihenfolge (Kommunikationen **vor**
  Dokumentationen), danach Patient; Audit-Spuren zum Patienten werden entfernt,
  ein `PATIENT_PURGED`-Tombstone (ohne PII) bleibt.

## 6. Profile / Konfiguration

| Profil | Zweck |
|---|---|
| `postgres` | Schema + Referenzdaten (Prompt, Provider, Testfälle). Produktionsbasis. |
| `+ demo` | + Demo-Seeds (bekannte Passwörter, Synthetik-Patienten). **Nie Produktion.** |
| `test` | H2 + Demo-Seeds für Tests (eigenes Test-JWT-Secret). |

- Produktion ohne Seeds: `SPRING_PROFILES_ACTIVE=postgres` + `BOOTSTRAP_ADMIN_PASSWORD`
  (≥ 8 Zeichen) → `AdminBootstrap` legt Org + Admin an (BCrypt + Audit).
- Secrets ausschließlich via Umgebung/`.env` (`.env` git-ignoriert; `.env.example`
  nur Platzhalter). Compose bindet Ports nur an Loopback.
- Backups: `scripts/backup.sh` (`pg_dump -Fc` + SHA256 + `pg_restore --list`-Check,
  Rotation 14, optional AES-256-Verschlüsselung + rsync-Offsite) /
  `scripts/restore.sh` (Default Prüfmodus mit Kennzahlenvergleich,
  `--force` für Echt-Restore). Details + Retention-Konfig s. README.

## 7. Status: IMPLEMENTIERT / TEILWEISE / OFFEN

IMPLEMENTIERT: Cookie-Auth mit Rotation + Reuse-Erkennung, CSRF-Origin-Check,
CORS/Hardening-Header, Rate-Limit (Auth-Endpunkte), Tenant-Scoping + 404, RBAC+ABAC,
DRAFT→HITL mit DB-Transitionen, Provenienz, Consent-403, Pseudonymisierungs-Schicht,
Fallback-Default-false + Audit-Kennzeichnung, Audit-append-only (API) + PII-arm,
Purge mit Tombstone, Demo/Prod-Profiltrennung, Bootstrap-Admin, Backup-Skripte.
TEILWEISE: Audit-Unveränderlichkeit (nur API, kein DB-Trigger/RLS); globale
Config-Tabellen (dokumentiert, kein Leak, aber nicht mandantiert); K8s-Manifeste
(Beispiel inkl. TLS/NetPol/HPA, Cluster-seitiges Vault/KMS/Monitoring beim
Betreiber); Webhook nur `WEBHOOK_URL`-Versand bei Freigabe.
OFFEN / VOR PILOT ERFORDERLICH: TLS-Terminierung + Secret-Management (Vault/KMS),
  zentrales Logging/Monitoring/Alerting, WAF, verteiltes Rate-Limit, DB-Backup-
  Verschlüsselung + Offsite + Restore-Nachweis, AVV/EU-Residenz-Nachweis, echte
  Anonymisierungs-/De-Identifikationsstrategie (Stellungnahme Datenschutz),
  Aufbewahrungs-/Löschkonzept mit Fristen, Penetrationstest, Freigabeprozess für
  Prompt-/Modellwechsel (Eval-Gates), Praxissoftware-Anbindung (FHIR/Adaptervertrag).

**Nicht behaupten:** „MDR-konform", „DSGVO-konform", „Medizinprodukt",
„anonymisiert", „Zertifizierungsreife". Erlaubt: „Technisch gehärteter PoC
mit QME-reviewfähiger Grundlage."

## 8. Bekannte PoC-Grenzen (nicht verschweigen)

- Access-Token (10 Min) nach Logout/Passwortwechsel technisch noch gültig bis Ablauf
  (nur Refresh wird widerrufen) — bewusst kurze Laufzeit, dokumentierte Restrisiko.
- `user_session`-Tabelle ohne DB-seitige Audit-Immutability; `audit_log` ohne
  DB-Trigger gegen UPDATE/DELETE (Anwendungs-Konvention + API-405).
- `app_user.username` global UNIQUE (gleicher Login in zwei Mandanten unmöglich);
  `organisation.name` global UNIQUE.
- Mock-Provider und Mock-Versand sind Demo-Platzhalter (gekennzeichnet, nie klinisch).
- Pseudonymisierung ist Regex-basiert und unvollständig (s. Security-Doku).
- K8s-Beispiel deckt Backend/Frontend/DB (PVC), Ingress-TLS, NetworkPolicy, HPA
  und Secrets-Template ab; Cluster-seitig bleiben cert-manager, StorageClass,
  Vault/KMS-Anbindung, Monitoring/Logging, WAF und Image-Signierung
  Betreiberaufgabe (s. `kubernetes/README.md`).
- Keine E2E-Verschlüsselung Patientendaten at-rest über Postgres-Standard hinaus;
  kein Field-Level-Encryption.
