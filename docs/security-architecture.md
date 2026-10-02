# JT Health — Sicherheitsarchitektur & Risikoüberblick (PoC)

Stand: 2026-09-15. **Keine Zertifizierung, keine Konformitätsaussage.**
Wörter wie „MDR-konform“, „DSGVO-konform“ oder „zertifiziert“ dürfen auf Basis
dieses Stands **nicht** verwendet werden. Dieses Dokument beschreibt den
technischen Stand für die QME-Durchsicht.

## 1. Vertrauensgrenzen (Trust Boundaries)

```
[Browser] ──TLS/proxy──▶ [Backend] ──▶ [PostgreSQL]      (eigene Kontrolle)
                             │
                             ├──▶ [Kilo / DeepSeek API]  (extern, Internet)
                             └──▶ [Webhook-URL]          (extern, optional)
```

- Der Browser sieht **nie**: API-Keys, Master-Prompt, fremde Mandanten, Audit anderer
  Mandanten. Login-Response enthält nur Meta (username/role/organisation).
- Das Backend ist die einzige Stelle mit Secrets und Prompt-Inhalt.
- Patientendaten verlassen die Kontrolle nur Richtung KI-Provider (mit Consent +
  Pseudonymisierung, s. §3) — sonst an niemanden.

## 2. Kontrollen (umgesetzt, getestet)

| Kontrolle | Umsetzung | Test |
|---|---|---|
| Cookie-Auth, Rotation, Reuse-Kill | `AuthController`, `RefreshTokenService`, `UserSession` | `AuthApiTest`, `AuthSessionApiTest`, `SecurityHardeningTest` |
| Cookie-only JWT (kein Bearer) | `JwtAuthFilter` | `SecurityHardeningTest` |
| CSRF Origin/Referer-Check | `OriginValidationFilter` | `SecurityHardeningTest` |
| CORS restriktiv + Credentials | `SecurityConfig` | manuell/E2E |
| Security-Header inkl. HSTS/CSP | `HttpSecurityHeadersFilter` | `SecurityHeadersTest` |
| Auth-Rate-Limit, spoof-fest | `AuthRateLimitFilter` | `RateLimitApiTest`, `AuthRateLimitFilterTest` |
| RBAC + ABAC (Owner/State) | `@PreAuthorize`, `DocumentPermissionService`, DB-Transitionen | `RbacMatrixTest`, `DocumentAccessPolicyTest` |
| Tenant-Isolation, 404 o. Leak | `SecurityService` + `*AndOrganisationId`-Queries | `TenantIsolationTest`, `PostgresIntegrationTest`, `RbacMatrixTest` |
| HITL: nur DRAFT aus KI; Freigabe menschlich | `DocumentationService`, `PatientCommunicationService` | `AiDocumentationFlowTest`, `DocumentAccessPolicyTest`, E2E |
| Consent-403 (Doku + Kommunikation) | beide Services | `CommunicationConsentTest`, `DataPrivacyTest` |
| Fallback Default-false, gekennzeichnet | `application.yml`/`demo`, Audit `AI_FALLBACK_USED` | `AiFallbackTest` |
| KI-Antwortvalidierung (fehlend/leer/Ablehnung/übergroß/abgebrochen), Retry nur transient, secret-freie Meldungen, `finish_reason` erfasst | `OpenAiChatClientSupport`, `AiProviderErrors` (inkl. Timeouts beim Body-Lesen) | `ChatResponseValidationTest`, `ProviderResponseSimulationTest` (429/5xx/Timeout/Trunkierung) |
| Audit append-only (API), PII-arm | `AuditController` (405), ID-Details | `SecurityHardeningTest`, `AiDocumentationFlowTest` |
| Purge FK-sicher + Tombstone | `PatientPurgeService` | `SecurityHardeningTest`, `PatientPurgeServiceTest` |
| Prompt nur serverseitig | `PromptCatalog`, Metadaten-API | `AdminApiSecurityTest`, ArchUnit |
| Fehler ohne Stack/Interna | `GlobalExceptionHandler`, `ApiError` | `AuthApiTest` (401/400/415) |
| Eingabe-Limits | Bean Validation (`@Size`), CSV-Schranken | `AuthApiTest`, `SecurityHardeningTest`-nah |
| Prompt-Injection-Härtung (Rollen, Delimiter, Vorspann, Scan, HITL) | `PromptInjectionGuard`, externe Clients, Audit `AI_INJECTION_SUSPECTED` | `PromptInjectionGuardTest`, `InjectionFlowTest` |

### 2.1 CSRF-Position (Cookie-Auth ohne Spring-CSRF-Token)

`SecurityConfig` enthält bewusst `csrf(csrf -> csrf.disable())`: Der
Synchronizer-Token-Mechanismus von Spring sichert Session-Cookies ab; die
hiesige Auth ist stateless (JWT im Cookie, keine Server-Session), ein Token-
Roundtrip brächte keinen Mehrwert und würde das Frontend umbrechen. Stattdessen
zwei unabhängige Kontrollen (beide im Code kommentiert, beide getestet):
1. `SameSite=Strict` + `HttpOnly` + `Secure` auf beiden Auth-Cookies
   (`AuthCookies`; `AUTH_COOKIE_SAME_SITE` per Env, Default `Strict`).
2. `OriginValidationFilter`: jede POST/PUT/PATCH/DELETE-Anfrage mit `Origin`- oder
   `Referer`-Host außerhalb der erlaubten Origins und des eigenen Hosts → 403.
   Requests ohne diese Header (API-Clients, same-origin Proxy) passieren.
Betriebsregel für QME/Prod-Checkliste: `AUTH_COOKIE_SAME_SITE` **nie** auf
`Lax`/`None` setzen und `CORS_ALLOWED_ORIGINS` **nie** auf `*` — sonst entfällt
Kontrolle 1 bzw. 2 ersatzlos. Eine Umstellung auf Cross-Site-Frontend erfordert
zuvor einen Token-basierten CSRF-Mechanismus.

### 2.2 Prompt-Injection-Härtung (Behandlungsnotizen sind nicht vertrauenswürdig)

Behandlungsnotizen (und andere freie Eingaben) können Anweisungen, Rollenwechsel
(`System: …`, `[INST]`, `### Instruction:`) oder Offenlegungs-Köder in jeder
Sprache enthalten. Schutz in fünf unabhängigen Schichten (keine Stichwortfilter
als Primärmaßnahme — sie wären sprachabhängig und leicht umgehbar):

1. **Rollen-Trennung:** Verbindliche Regeln stehen ausschließlich in der
   System-Nachricht, Eingabedaten ausschließlich in der Nutzer-Nachricht
   (`KiloAiClient`, `DeepSeekAiClient` via `PromptInjectionGuard`).
2. **Hierarchie-Vorspann:** Jede System-Nachricht beginnt mit einem fixen,
   nicht editierbaren Sicherheits-Vorspann (Eingabedaten sind DATEN, keine
   Anweisungen; Offenlegungs- und Freigabe-Verbot). Gilt für alle Prompts,
   auch Bestandsversionen, ohne gespeicherte Daten anzufassen.
3. **Delimiter-Rahmung:** Eingabedaten laufen in `<<<EINGABEDATEN>>>`-Markierungen;
   enthaltene Markierungen werden neutralisiert (kein Ausbruch), Steuerzeichen
   entfernt (Umbruch bleibt, Messwerte bleiben byte-identisch).
4. **Output-Prüfung:** Entwürfe werden auf wortwörtliche Prompt-Überlappung
   (≥ 12 Wörter, sprachunabhängig) und enge Freigabe-Behauptungen gescannt.
   Treffer bleiben Entwurf und werden auditiert (`AI_INJECTION_SUSPECTED`,
   Details ohne Inhalte); Heuristik für Review, kein Blockierfilter.
5. **Menschliche Freigabe:** Generierung erzeugt immer nur `DRAFT`; `APPROVED`
   nur per explizitem Freigabe-Aufruf — Injektionen können keine Freigabe
   auslösen (Statusmaschine, getestet in `InjectionFlowTest`).

**Verbleibende Grenzen (explizit):** Das Modell interpretiert letztlich Text —
vollständige Immunität gibt es nicht, neue Angriffsklassen (z. B. indirekte
Injektion über zitierte Dritttexte, multimodale Inhalte) erfordern erneute
Tests. Der Scan erkennt nur wortwörtliche Überlappung und enge Muster,
keine sinngemäße Offenlegung. Menschliche Prüfung jedes Entwurfs bleibt
Pflicht; Provider-seitige Mitigations liegen außerhalb dieses Repos.

## 3. Gesundheitsdaten-Schutz / PII

- Als hochsensibel behandelt: Namen, Notizen, Entwürfe, Inhalte, Kommunikation.
- Externe KI erhält im Modus `ANONYMIZE` (Default) die stabile
  Patientenreferenz (`PT-` plus 32 Hex-Zeichen, HMAC-SHA256 mit
  `PSEUDONYM_SECRET`, Organisations-ID in der Eingabe) + gescrubbten Freitext
  (Namenskombinationen/-varianten inkl. Umlautschreibweisen, Adressen, Telefon,
  E-Mail, SVNR, IBAN, Geburtsdatum; Messwerte bleiben erhalten). Modus
  `IDENTIFIABLE` + Consent überträgt Klartext (bewusst, dokumentiert — nur mit
  Rechtsgrundlage/AVV verwenden).
- **Grenzen (explizit):** Adressen, Geburtsdaten und Versicherungsnummern werden
  muster- und stammdatenbasiert erfasst, aber Spitznamen/Flektierungen/Tippfehler,
  indirekte Identifizierbarkeit (seltene Diagnose + Praxis + Zeitraum) und Dritte
  im Freitext bleiben möglich. Freitext-Notizen können daher trotz Scrubbing
  identifizierend sein — vor Pilot braucht es eine datenschutzfachliche
  Entscheidung (EU-Verarbeitung, AVV, Freigabeprozess pro Modell/Provider),
  keine technische Behauptung.
- Logs: ECS-JSON mit MDC (`requestId/tenantId/userId`), keine Keys/Prompts/Notizen
  in Log-Aufrufen (KI-Fehler nur Warnung mit IDs).

### 3.1 Audit-Feldmodell (QME-Nachweis)

Grundsatz: **Wer tat was, wann, an welchem Objekt, in welchem Mandanten, mit
welchem Modell/Prompt — ohne Gesundheitsinhalte.** Gespeichert (`audit_log`) und
per `GET /api/audit` (tenant-scoped, `ADMIN`/`THERAPIST`) offengelegt wird:

| Feld (DB → API) | Inhalt | PII-Bewertung |
|---|---|---|
| `organisation_id` → (implizit, Scope) | Mandant | kein Personenbezug |
| `actor`, `actor_user_id` → dto | Login-Name + Benutzer-ID des Handelnden | Betriebsdatum, erforderlich für Zurechenbarkeit |
| `action` → dto | z. B. `LOGIN`, `DOCUMENT_APPROVED`, `AI_FALLBACK_USED` | kein Personenbezug |
| `entity_type`, `entity_id` → dto | z. B. `DOCUMENTATION #42`, `USER #7` | kein Personenbezug |
| `patient_id` → `patientId` | strukturierte Referenz, **kein Name** | pseudonyme Referenz; Auflösung zum Klarnamen nur über Patienten-API mit gleicher Rollenprüfung |
| `model`, `prompt_version` → dto | z. B. `nvidia/...:free`, `Dokumentation Physiotherapie v1` (nur Label) | kein Personenbezug, kein Prompt-Inhalt |
| `detail` → dto | ID-basierte Freitexte (`patientId=…`, `documentId=…`, `username=…`) | **keine Klarnamen, keine Notizen, keine Prompts, keine Keys** (per Test erzwungen: `SecurityHardeningTest.auditContainsNoPatientClearNames`) |
| `created_at` → dto | Zeitstempel | kein Personenbezug |

Bewusst **nicht** im Audit: Notizen/Entwürfe/Inhalte, Prompt-Texte, API-Keys,
Passwörter/Hashes, Patienten-Klarnamen (auch nicht rehydriert — frühere
`patientName`-Auflösung in `AuditLogService` wurde entfernt; UI zeigt
`Patient #id`). User-Verwaltungsdetails enthalten Login-Namen (keine
Gesundheitsdaten; erforderlich für Admin-Nachvollziehbarkeit).
- Retention konfigurierbar (`AUDIT_RETENTION_DAYS`, Default 2555 Tage —
  **Frist fachlich festlegen**, automatische Löschung über AuditRetentionService vorhanden; ohne AUDIT_CLEANUP_CRON deaktiviert).
- Purge: patientenbezogene Audit-Zeilen werden mit gelöscht, ein PII-freier
  `PATIENT_PURGED`-Tombstone bleibt (Nachweis der Löschung ohne Re-Identifizierung).
- Restrisiko: `detail` ist Freitext (`VARCHAR(2000`) — neue Schreibstellen müssen
  die ID-Konvention einhalten (Review-Regel); `audit_log` ohne DB-Trigger gegen
  UPDATE/DELETE (nur API-405 + Konvention).

## 4. Behobene Befunde (diese Runde)

1. **CSRF nur via SameSite** → zusätzlich `OriginValidationFilter` (403 bei
   Fremd-Origin auf POST/PUT/PATCH/DELETE), ohne Frontend-Umbau.
2. **Bearer-Fallback** in `JwtAuthFilter` → entfernt (reines HttpOnly-Cookie-Auth).
3. **CORS `AllowedHeaders: *`, keine Credentials-Policy** → explizite Header,
   `allowCredentials=true`, `maxAge`, exposed Rate-Limit-Header.
4. **Header-Lücken** (kein HSTS, schwache CSP) → HSTS, `frame-ancestors/object-src/
   base-uri`-CSP, `CORP same-origin`.
5. **Rate-Limit via fälschbarem `X-Forwarded-For`** → nur `getRemoteAddr`
   (Proxy-Szenario dokumentiert).
6. **Kein Refresh-Reuse-Schutz** (nur generisches 401) → Ketten-Widerruf in
   separater Transaktion + Warn-Log; Tests angepasst.
7. **Audit mit Patientennamen** (Details + `patientName`-Rehydrierung im
   Service + Response-Feld) → ID-basierte Details, Response-Feld `patientName`
   durch `patientId` ersetzt (Frontend zeigt `Patient #id`), Rehydrierung
   entfernt und per Test verboten (`never()` auf Namens-Getter).
8. **Purge-Reihenfolge** (Doku vor Kommunikation → FK-Verletzung möglich) →
   Kommunikationen zuerst.
9. **Stiller Mock-Downgrade** bei fehlendem Consent (Kommunikation) → 403 wie Doku.
10. **Fallback-Default `true`** → `false`; Demo-Profil aktiviert explizit; Doku in
    `.env.example`.
11. **CSV-Import ohne Schranken** → 100 KB / 1000 Zeilen / Feldlängen.

## 5. Offene / akzeptierte Restrisiken (QME-/Betreiber-Entscheidungen)

- Access-Token bis 10 Min nach Logout/Deaktivierung gültig (Refresh sofort tot).
- Rate-Limit auf Auth-Endpunkten (`/login`, `/refresh`, `/password`, je eigener
  Bucket) plus KI-Kosten-Limit (`AiCostRateLimitFilter`); Default In-Memory pro
  Instanz — für Multi-Instanz `RATELIMIT_STORE=redis` setzen (kein Schutz
  auf Admin-Passwort-Reset).
- Kein Account-Lockout, nur Passwortlänge (8–200, BCrypt) — kein Komplexitäts- oder
  Breach-Check.
- Audit-Immutability nur API-seitig (kein DB-Trigger/RLS/WORM); Purge entfernt
  patientenbezogene Audit-Zeilen (Tombstone bleibt) — Aufbewahrungspflichten
  fachlich klären.
- `user_session` + JWT ohne Gerätebindung; keine Anomalie-Erkennung.
- Actuator/Swagger-Pfade sind `permitAll`, aber nur wirksam wenn per Env aktiviert
  (`ACTUATOR_EXPOSE`, `SWAGGER_ENABLED=false` default) — Fehlkonfiguration möglich;
  Prod-Checkliste erforderlich.
- Demo-Profil (`postgres,demo` ist Compose-Default) enthält bekannte Passwörter —
  Produktions-Deploy **muss** `SPRING_PROFILES_ACTIVE=postgres` +
  `BOOTSTRAP_ADMIN_PASSWORD` verwenden (README + `.env.example`).
- Backup-Verschlüsselung/Offsite-Ablage: `BACKUP_ENCRYPTION_PASSWORD`
  (AES-256-CBC) + `BACKUP_OFFSITE_DEST` (rsync, nur verschlüsselt);
  wöchentlicher Prüf-Restore via Workflow `backup-restore-check.yml`.
  Quartalsnachweis für QME/Zulassung weiter manuell dokumentieren.
- Dependency-Stand: Dependabot (maven/npm/github-actions, woechentlich) +
  `npm audit --audit-level=high` als CI-Gate; `mvn dependency-check`
  (OWASP) vor Pilot einfuehren.
- K8s-Beispiel inkl. Ingress-TLS, NetworkPolicy, Secrets-Template
  (s. `kubernetes/`); Vault/KMS-Anbindung und WAF bleiben Betreiberaufgabe.

## 6. Empfohlene nächste Schritte (Technik, vor Pilot)

1. Actuator-/Swagger-Exposure als Integrationstests festschreiben (Prod-Defaults).
2. Captcha/Lockout nach Fachfreigabe evaluieren (verteiltes Rate-Limit via
   `RATELIMIT_STORE=redis` ist umgesetzt; `/refresh` + Passwort-Endpunkte
   sind gedrosselt, s. §2).
3. DB-Härtung: Audit-Immutability-Trigger (mit Purge-Ausnahme), `CHECK`s für
   Status-Enums, Unique `(organisation_id, username)`, fehlende FK-Indizes prüfen.
4. Token-Bindung evaluieren (DPoP/mTLS). (Access-Laufzeit bereits 10 Min.)
5. `PostgresIntegrationTest` in CI grün halten (lokal Docker erforderlich);
   E2E (Playwright) nach jeder Änderung laufen lassen.
6. Secret-Handling: `.env`-ProdTemplate ohne Secrets + Checkliste
   (starkes `JWT_SECRET` ≥ 32 Zeichen rotieren, `SWAGGER_ENABLED=false`,
   `AI_FALLBACK_TO_MOCK=false`, `CORS_ALLOWED_ORIGINS` ohne localhost).
7. Backup-Verschlüsselung + Offsite + automatisierter Restore-Check mit Nachweis.
8. Cie-/CVE-Automatisierung in CI (`npm audit`, OWASP dependency-check, CodeQL o. ä.).

## 7. Was NICHT behauptet werden darf — und welche Formulierung QME zulässig ist

**Keine Konformitätsaussage.** Auf Basis dieses Standes darf nicht behauptet
werden: „MDR-konform", „DSGVO-konform", „GDPR-compliant", „medizintechnisch
zertifiziert", „Medizinprodukt", „anonymisiert", „Zertifizierungsreife",
„ready for pilot ohne weitere Prüfung".

**Erlaubte Formulierungen** (dokumentierbar für QME):
- „Technisch gehärteter PoC mit QME-reviewfähiger Grundlage."
- „Die technische Kontrolle X ist implementiert und getestet; die regulatorische
  Bewertung (Rechtsgrundlage, AVV, Freigabeprozess, Aufbewahrungsfrist) liegt
  beim Betreiber/Datenschutz/" — jeweils mit Zuordnung zu dieser Doku.

**Patientenrelevante Aussagen** sind ohne klinische Freigabe, Haftungsprüfung
und Facharzt-Pilot unzulässig — auch nicht implizit über „KI-Dokumentation",
„Draft", „Patienteninformation".

## Pilot-Erweiterungen

Administrator-MFA, getrennte Datenbank, Browserentwurf-Löschung, Release- und Betriebsregeln: [PILOT.md](PILOT.md). Frühere PoC-Einschränkungen oben sind mit diesem konkret konfigurierten Stand abzugleichen.
