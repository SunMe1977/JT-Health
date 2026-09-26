# Security & Permissions (RBAC)

Stand: granulares RBAC, Backend-first. Das Backend (`PermissionService`) ist die
alleinige Sicherheitsinstanz. Frontend-Permissions (CASL, Navigation) dienen nur
der UX und ersetzen niemals die Backend-Autorisierung.

> Keine Compliance-Aussagen: Diese Implementierung begründet für sich genommen
> keine GDPR-/MDR-Konformität und keine Zertifizierung.

## 1. Rollen

`backend/src/main/java/at/jtphysio/user/AppUserRole.java` — ein User hat genau
eine Rolle (`AppUser.role`, `nullable=false`):

| Rolle       | Bedeutung (technisch, keine Funktionsbeschreibung) |
| ----------- | -------------------------------------------------- |
| `ADMIN`     | Organisations-Administration + alle Fachrechte     |
| `THERAPIST` | Fachliche Arbeit (Patienten, Doku, Notes, Termine) |
| `MITARBEITER` | Lesend + Termine + eigene Aktivitäten            |

Spring-Mapping: `AppUserPrincipal.getAuthorities()` liefert `ROLE_<ROLLE>` plus
`PERM_<PERMISSION>` je effektiver Permission (Debug/HasAuthority, kein Ersatz
für `PermissionService`).

## 2. Permissions

Zentrale Liste: `backend/src/main/java/at/jtphysio/user/AppPermission.java`
(absichtlich im `user`-Paket: vermeidet den Paketzyklus `user <-> security`,
siehe `ArchitectureTest.modulesAreFreeOfCycles`).

Patient: `PATIENT_READ/CREATE/UPDATE/ARCHIVE` · Dokumentation:
`DOCUMENT_READ/GENERATE_AI/APPROVE/REJECT/UPDATE/DELETE` (+ Alias
`AI_DOCUMENT_GENERATE` für `DOCUMENT_GENERATE_AI`) · Notizen:
`NOTE_READ/CREATE/UPDATE/DELETE` · Termine:
`APPOINTMENT_READ/CREATE/UPDATE/DELETE` · Kommunikation:
`COMMUNICATION_READ/CREATE/SEND` · Aktivitäten/Audit:
`ACTIVITY_READ_SELF/ACTIVITY_READ_ORGANISATION/AUDIT_READ` · Benutzer:
`USER_READ/CREATE/UPDATE/DISABLE/PASSWORD_RESET/ROLE_ASSIGN` · AI:
`AI_MODEL_READ/AI_PROVIDER_MANAGE/AI_PROMPT_READ/AI_PROMPT_MANAGE/AI_EVALUATION_RUN` ·
Einstellungen/Consent: `SETTINGS_READ/SETTINGS_MANAGE/CONSENT_READ/CONSENT_MANAGE`.

Reserviert (derzeit kein Endpunkt, für zukünftige Endpunkte vorgesehen):
`DOCUMENT_UPDATE/DELETE`, `NOTE_UPDATE/DELETE`, `APPOINTMENT_UPDATE/DELETE`,
`ACTIVITY_READ_ORGANISATION`, `USER_DISABLE/ROLE_ASSIGN`, `SETTINGS_MANAGE`
(außer Integrationen), `AI_PROMPT_READ` (derzeit nur ADMIN).

## 3. Permission Matrix (implementiert)

Quelle: `backend/src/main/java/at/jtphysio/user/RolePermissions.java`.
Ausführbarer Vertrag: `PermissionServiceTest` + `RbacMatrixTest`.

| Permission              | ADMIN | THERAPIST | MITARBEITER |
| ----------------------- | ----- | --------- | ----------- |
| PATIENT_READ            | ✓     | ✓         | ✓           |
| PATIENT_CREATE          | ✓     | ✓         | ✗           |
| PATIENT_UPDATE          | ✓     | ✓         | ✗           |
| PATIENT_ARCHIVE         | ✓     | ✓         | ✗           |
| DOCUMENT_READ           | ✓     | ✓         | ✓           |
| DOCUMENT_GENERATE_AI / AI_DOCUMENT_GENERATE | ✓ | ✓ | ✗ |
| DOCUMENT_APPROVE        | ✓ (+Owner-Bypass) | eigene DRAFTs | ✗ |
| DOCUMENT_REJECT         | ✓ (+Owner-Bypass) | eigene DRAFTs | ✗ |
| NOTE_READ               | ✓     | ✓         | ✓           |
| NOTE_CREATE             | ✓     | ✓         | ✗           |
| APPOINTMENT_READ        | ✓     | ✓         | ✓           |
| APPOINTMENT_CREATE      | ✓     | ✓         | ✓           |
| COMMUNICATION_READ      | ✓     | ✓         | ✓           |
| COMMUNICATION_CREATE    | ✓     | ✓         | ✗           |
| COMMUNICATION_SEND      | ✓     | ✓         | ✗           |
| ACTIVITY_READ_SELF      | ✗ (nutzt AUDIT_READ) | ✓ | ✓ |
| AUDIT_READ              | ✓     | ✗         | ✗           |
| USER_READ/CREATE/UPDATE/PASSWORD_RESET | ✓ | ✗ | ✗ |
| AI_MODEL_READ           | ✓     | ✓         | ✗           |
| AI_PROVIDER_MANAGE      | ✓     | ✗         | ✗           |
| AI_PROMPT_READ/MANAGE   | ✓     | ✗         | ✗           |
| AI_EVALUATION_RUN       | ✓     | ✗         | ✗           |
| SETTINGS_READ           | ✓     | ✓         | ✓           |
| CONSENT_READ/MANAGE     | ✓     | ✗         | ✗           |

Entscheidungen (aus Bestand abgeleitet, nicht blind übernommen):

- `POST /api/patients` + `PATCH /api/patients/{id}` waren ohne Annotation für
  MITARBEITER offen, obwohl das Frontend sie versteckte → jetzt
  `PATIENT_CREATE/UPDATE` (nur ADMIN+THERAPIST). Schließung dokumentiert in
  `RolePermissions`.
- `GET /api/audit/my-activity` bleibt für ADMIN 403 (Bestand
  `hasAnyRole('THERAPIST','MITARBEITER')`); ADMIN nutzt `/api/audit`. Daher hat
  ADMIN bewusst **nicht** `ACTIVITY_READ_SELF` (einzige Ausnahme von „ADMIN hat
  alles“).
- `PUT /api/ai/models` braucht `AI_PROVIDER_MANAGE` (ändert aktive Auswahl,
  bisher `hasRole('ADMIN')`); `GET` braucht `AI_MODEL_READ` (bisher
  ADMIN+THERAPIST).
- `GET /api/integrations/adapters` braucht `SETTINGS_MANAGE` (bisher
  `hasRole('ADMIN')`); reines `SETTINGS_READ` hätte THERAPIST/MITARBEITER
  geöffnet.
- Dashboard-Endpunkte waren annotationslos offen → jetzt explizit
  `PATIENT_READ` (summary), `APPOINTMENT_READ` (appointments), `DOCUMENT_READ`
  (open-documents); alle Rollen behalten Zugriff.
- THERAPIST erhält bewusst **kein** `AI_PROMPT_READ`/`CONSENT_READ`: diese
  Admin-GET-Endpunkte waren bisher `hasRole('ADMIN')`-gesperrt und bleiben es.

## 4. Backend Enforcement (implementiert)

`backend/src/main/java/at/jtphysio/security/PermissionService.java`
(Bean-Name `permissionService`) — einzige Auswertungsinstanz, aktuell
`ROLE → PERMISSIONS` (siehe §10 für Overrides).

Controller-Muster (keine verstreuten String-Literale, Enum via SpEL):

```java
@PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).PATIENT_READ)")
```

Objekt-Level zusätzlich (beide Bedingungen müssen gelten):

```java
@PreAuthorize("@permissionService.has(authentication, T(at.jtphysio.user.AppPermission).DOCUMENT_APPROVE)"
    + " and @perm.isDocumentOwner(#patientId, #documentId)")
```

Abgesicherte Endpunkte (alle bisherigen `hasRole`/`hasAnyRole` ersetzt; Rest:
nur Kommentare):

- `PatientController`: list/get → `PATIENT_READ`; create → `PATIENT_CREATE`;
  update → `PATIENT_UPDATE`; purge/delete/purge-hard/import → `PATIENT_ARCHIVE`.
- `DocumentationController`: history → `DOCUMENT_READ`; generate →
  `DOCUMENT_GENERATE_AI`; approve/reject → `DOCUMENT_APPROVE/REJECT` + Owner.
- `NoteController`: list → `NOTE_READ`; create → `NOTE_CREATE`.
- `AppointmentController`: list → `APPOINTMENT_READ`; create →
  `APPOINTMENT_CREATE`.
- `PatientCommunicationController`: list → `COMMUNICATION_READ`;
  generate/approve → `COMMUNICATION_CREATE`; send → `COMMUNICATION_SEND`.
- `AuditController`: `GET /api/audit` → `AUDIT_READ`;
  `GET /api/audit/my-activity` → `ACTIVITY_READ_SELF`.
- `AiModelController`: `GET /models` → `AI_MODEL_READ`; `PUT /models` →
  `AI_PROVIDER_MANAGE`.
- `AdminUserController`: Klasse → `USER_READ`; create → `USER_CREATE`; update →
  `USER_UPDATE`; password-reset → `USER_PASSWORD_RESET`.
- `AdminController`: Klasse → `SETTINGS_READ` (Baseline); prompts GET →
  `AI_PROMPT_READ`; prompts create/update/optimize(-async)/status →
  `AI_PROMPT_MANAGE`; providers → `AI_PROVIDER_MANAGE`; ai-consent GET/PUT →
  `CONSENT_READ/MANAGE`.
- `AdminEvaluationController` + `AdminPromptEvaluationController` →
  `AI_EVALUATION_RUN`.
- `IntegrationAdapterController` → `SETTINGS_MANAGE`.
- `DashboardController`: summary/appointments/open-documents → siehe oben.

Login/Session: `AuthController.LoginResponse` enthält zusätzlich
`permissions: Set<String>` (effektive Permissions der Rolle). Cookies/JWT/
Refresh-Rotation unverändert; `JwtAuthFilter` lädt Rolle DB-aktuell.

## 5. Frontend Enforcement (nur UX, implementiert)

- `frontend/src/rolePermissions.ts`: Spiegel der Backend-Matrix + Helper
  `effectivePermissions()` / `hasPermission()` (Backend-`permissions` aus
  `/api/auth/me` bevorzugt, sonst Rollen-Fallback).
- `frontend/src/abilities.ts`: `defineAbilitiesFor()` mappt Backend-Permissions
  auf bestehende CASL Actions/Subjects (keine zweite Logik); ADMIN behält
  `manage-all`. Manipulierte Rolle im Frontend ist nutzlos (Test:
  „manipulierte Rolle“ in `abilities.test.ts`).
- `frontend/src/appNav.ts`: `buildNavSectionsFromPermissions()` — kein
  `AUDIT_READ` → kein Audit Log; kein `USER_READ` → keine Benutzerverwaltung;
  kein `AI_PROVIDER_MANAGE` → keine AI-Provider; kein `AI_PROMPT_MANAGE` →
  keine Prompt-Verwaltung. Alte Signatur `buildNavSections(bool, bool)` bleibt
  als Wrapper (bestehende Tests grün).
- `App.tsx`: Routen-Gates aus granularen Permissions (`/audit` →
  `AUDIT_READ`, `/admin/*` → `USER_READ`/`AI_PROMPT_MANAGE`/
  `AI_PROVIDER_MANAGE`/`CONSENT_READ`/`AI_EVALUATION_RUN`, `/activity` →
  `ACTIVITY_READ_SELF` mit Admin-Redirect nach `/audit`).
- `PatientDetail.tsx`: Kontakt-Edit → `PATIENT_UPDATE`; Kommunikation
  Freigeben/Versenden → `COMMUNICATION_CREATE/SEND` (war zuvor ungegated, Backend
  lieferte 403); `Dashboard.tsx`/`Patients.tsx`: Create-Gates → `PATIENT_CREATE`.
- `AdminUsers.tsx`: Tabelle (Name, Username, Rolle, Status, Organisation) +
  aufklappbare effektive Standard-Permissions je Rolle; keine Checkbox-Wand
  (PoC-Entscheidung, §10).

## 6. Object-Level Security (implementiert, erhalten)

`DocumentPermissionService` (`@Component("perm")`) unverändert: ADMIN-Bypass,
sonst `findByIdAndOrganisationIdAndPatientId` (404 bei Fremd-Org) +
`createdBy == principal.username`. Approve/Reject = Permission **und** Owner.

## 7. Tenant Isolation (implementiert, erhalten)

Unverändert: `SecurityService.organisationId()` pro Request; Repositories nur
mit `...AndOrganisationId...`-Methoden; `UserManagementService`
(`requireOrganisationUser` → 404); Async-Runs prüfen `organisationId`.
`RbacMatrixTest`: Fremdmandant-Patient (`/api/patients/4`) → 404 für alle
Rollen; niemals Daten. JWT enthält weiterhin keine `orgId` (Rolle wird pro
Request aus der DB geladen).

## 8. Audit-Verhalten (implementiert)

- Neu: `USER_ROLE_CHANGED`, `USER_ENABLED`, `USER_DISABLED` (zusätzlich zu
  `USER_CREATED/UPDATED/PASSWORD_RESET/CHANGED`) — in
  `UserManagementService.update()` bei tatsächlicher Änderung publiziert.
- Datensparsam: nur Username + Rollenwechsel, keine Passwörter/Tokens/Prompts/
  Patientendaten.
- THERAPIST/MITARBEITER sehen weiterhin nur `my-activity`, nie `/api/audit`.

## 9. Testabdeckung

Backend (`.\mvnw test`, 219 Tests grün; Ausnahmen §10):

- `RbacMatrixTest` (erweitert, ~70 Fälle): PATIENT_CREATE/UPDATE für
  MITARBEITER 403; AI-Model PUT/Provider/Prompts/Consent/Integrationen/
  User-Update/Password-Reset für THERAPIST+MITARBEITER 403; Kommunikation-
  Generate für MITARBEITER 403; Lese-Endpunkte für alle 200; Cross-Tenant 404.
- `security/PermissionServiceTest` (neu, 5 Tests): Matrix-Vertrag je Rolle,
  ADMIN-Ausnahme `ACTIVITY_READ_SELF`, Fail-Closed bei unbekannten Namen,
  `PERM_`-Authorities.
- `ArchitectureTest` grün (keine Zyklen — `AppPermission`/`RolePermissions`
  liegen deshalb im `user`-Paket).

Frontend (`npx vitest run`, 75 Tests grün; `tsc -b` + `npm run lint` grün):

- `abilities.test.ts`: Backend-Permissions steuern CASL; manipulierte
  Admin-Rolle ohne Backend-Permissions erhält nichts.
- `rolePermissions.test.ts` (neu): Matrix-Spiegel je Rolle + Backend-Override.
- `appNav.test.ts`: fehlende Permissions blenden Audit/Benutzer/Provider/
  Prompts aus.

Security-Selbstversuch (manuell/Tests): direkte API-Calls ohne Permission →
403; fremde IDs → 404; `role=ADMIN` im Body oder CASL-Manipulation im Browser
ändern nichts (Backend prüft `AppUserPrincipal` aus DB, nicht Request-Daten).

## 10. Zukünftige Erweiterungen (nicht implementiert)

- `ROLE + USER OVERRIDES → EFFECTIVE PERMISSIONS`: `PermissionService.
  effectivePermissions()` ist der einzige Einstiegspunkt; Controller müssten
  dafür nicht angefasst werden. Keine Permission-DB-Tabellen eingeführt (kein
  Nutzen im PoC).
- Reservierte Permissions (§2) bei neuen Endpunkten (Update/Delete) verwenden.
- `ACTIVITY_READ_ORGANISATION`, `USER_DISABLE`, `USER_ROLE_ASSIGN`,
  `SETTINGS_MANAGE` feiner aufsplitten, sobald Endpunkte es erfordern.
- E2E (`frontend/e2e/roles.spec.ts`, braucht Docker-Stack `frontend:5173 +
  backend:8095`) und `PostgresIntegrationTest` (braucht Docker) konnten in
  dieser Umgebung nicht laufen (kein Docker-Daemon) — vor Ausführung der
  Änderungen gegenzuprüfen.
