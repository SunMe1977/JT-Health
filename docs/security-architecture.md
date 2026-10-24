# Sicherheitsarchitektur

[Dokumentation](README.md) · [Architektur](technical-architecture.md) ·
[Berechtigungen](SECURITY-PERMISSIONS.md) · [Pilotfreigaben](GO-LIVE.md)

Diese Übersicht beschreibt technische Kontrollen und verbleibende Grenzen des Repository-Arbeitsstands. Die
genannten Tests sind Prüfeinstiege, keine Aussage über einen aktuellen erfolgreichen Lauf. Der PoC ist bis zur
gesonderten Freigabe auf synthetische Daten begrenzt; es wird keine Zertifizierung oder Konformität zugesagt.

## Vertrauensgrenzen und Datenwege

| Grenze                         | Kontrolle                                                                   | Verbleibende Aufgabe                                                  |
| ------------------------------ | --------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Browser → Mitarbeiter-API      | Cookie-Authentifizierung, Origin-Prüfung, Rechte und Mandantenscope         | HTTPS, sichere Endgeräte und XSS-Schutz im Betrieb                    |
| Backend → PostgreSQL           | Organisationsgebundene Abfragen und Zustands-/Versionsprüfungen             | Zugriffsschutz, Datenträger, Backups und privilegierte Administration |
| Backend → externe KI           | Praxisfreigabe, Pseudonymisierung, begrenzte Antworten, menschliche Prüfung | Anbieter-/Modellfreigabe und Bewertung des tatsächlichen Datenflusses |
| Browser → Whisper über Backend | Sitzung, `NOTE_CREATE`, Patientenzugehörigkeit, Format-/Größenlimits        | Serverressourcen, Aufnahmen fachlich prüfen                           |
| Browser-Spracherkennung        | Vom Browser bereitgestellt                                                  | Separaten möglichen externen Sprachdienst bewerten                    |
| Backend → PDF/OCR              | Isolierter Worker, interner Schlüssel, Limits und Quellenprüfung            | Bibliotheken aktuell halten, repräsentative Dokumenttests             |
| Portal / Integrationsclients   | Eigene begrenzte Tokens, Ablauf und Widerruf                                | Sichere Einladungsübergabe und Identitätsprüfung                      |
| Externe Ereignisse / Google    | Signatur- bzw. Kanalprüfung; Google-OAuth und verschlüsselte Tokens         | Konkrete Anbieterregistrierung, Konten und Live-Abnahme               |

Patientenbezogene Informationen können je aktivierter Funktion an unterschiedliche Empfänger gelangen. Die
frühere Annahme „nur KI erhält Daten“ gilt nicht pauschal für Portal, Exporte, Browserdienste und neue
Integrationen. Maßgeblich sind die tatsächlich aktivierten Funktionen und deren Verträge.

## Anmeldung und Sitzungen

Mitarbeiter-Access-Tokens werden ausschließlich aus dem HttpOnly-Cookie gelesen. Refresh-Tokens sind opaque,
serverseitig gehasht und rotieren bei Erneuerung. Wiederverwendung eines widerrufenen Tokens führt zum
Widerruf aktiver Refresh-Sitzungen des Benutzers. Passwortänderungen/-resets widerrufen Refresh-Sitzungen
ebenfalls.

`AuthCookies` setzt standardmäßig `Secure` und `SameSite=Strict`. Das Access-Cookie hat `Path=/`, das
Refresh-Cookie `Path=/api`; die alte `/api/auth`-Variante wird entfernt. Das Portal und die Sandbox-API
besitzen eigene Bearer-Verträge. „Cookie-only“ bezieht sich auf den Mitarbeiter-JWT-Filter, nicht auf
sämtliche Endpunkte.

Logout und die eigene Passwortänderung widerrufen das aktuelle Access-JWT über seine JTI. `JwtAuthFilter`
prüft den Widerruf, den aktuellen Kontostatus und den MFA-Kontext. Im Pilot ist Administrator-MFA
verpflichtend; Provisionierung und Wiederherstellung stehen in [PILOT.md](PILOT.md).

### Grenzen des Access-Widerrufs

`RevokedJwtStore` ist ein Caffeine-Cache pro Backendinstanz, mit 15 Minuten Ablauf und maximal 10.000
Einträgen. Er ist weder persistent noch zwischen Instanzen geteilt. Ein Neustart, Cache-Verdrängung oder eine
andere Instanz kann deshalb die lokale Sperre verlieren. Die JWT-Laufzeit muss dazu passen; standardmäßig
beträgt sie zehn Minuten.

Der Widerruf des aktuellen Tokens ist kein nachgewiesener Widerruf aller bereits ausgegebenen Access-Tokens.
Das Deaktivieren eines Kontos wird dagegen bei jeder Authentifizierung erneut geprüft. Vor Mehrinstanzbetrieb
sind Access-Widerruf und Sitzungspolitik ausdrücklich zu bewerten; Redis für Ratenlimits löst dieses Problem
nicht automatisch.

## CSRF und öffentliche Endpunkte

Spring-CSRF-Tokens sind deaktiviert. Auch Cookie-basierte JWT-Authentifizierung benötigt CSRF-Schutz;
„stateless“ allein verhindert CSRF nicht. Die Anwendung verwendet dafür:

1. `SameSite=Strict` auf Auth-Cookies.
2. `OriginValidationFilter` für zustandsändernde Requests: prüft den Host aus Origin/Referer gegen erlaubte
   Hosts und den eigenen Requesthost. Er vergleicht nicht die vollständige Kombination aus Schema, Host und
   Port. Anfragen ohne beide Header passieren diesen Filter.
3. Explizite CORS-Origins und zugelassene Header.

`HttpOnly` verhindert das Lesen des Cookies durch JavaScript, ist aber allein kein CSRF-Schutz. `Secure`
bindet das Cookie an sichere Übertragung. Cross-Site-Frontend oder eine Lockerung von SameSite benötigen eine
neue Prüfung des Schutzkonzepts.

Health, Info, aktivierte Swagger-Endpunkte sowie ausgewählte Portal-/Integrationspfade sind in
`SecurityConfig` öffentlich erreichbar. Portal-/Integrationscontroller prüfen ihre eigenen begrenzten Zugänge
bzw. Signaturen. Ein `permitAll` ist dort keine fachliche Freigabe ohne Authentifizierung. Prometheus benötigt
im aktuellen Security-Vertrag Authentifizierung; die Pilotkonfiguration exponiert nur Health und Info.

## Kontrollübersicht und Prüfeinstiege

| Kontrolle                    | Implementierung                                                  | Tests / Nachweise im Repository                                               |
| ---------------------------- | ---------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Sitzung und Cookie-Auth      | `AuthController`, `RefreshTokenService`, `JwtAuthFilter`         | `AuthApiTest`, `AuthSessionApiTest`, `SecurityHardeningTest`                  |
| Origin-/Header-Schutz        | `OriginValidationFilter`, `HttpSecurityHeadersFilter`            | `SecurityHardeningTest`, `SecurityHeadersTest`                                |
| Auth- und KI-Ratenlimits     | `AuthRateLimitFilter`, `AiCostRateLimitFilter`, `RateLimitStore` | `RateLimitApiTest`, `AuthRateLimitFilterTest`                                 |
| Rechte / Objektzugriff       | `PermissionService`, `DocumentPermissionService`                 | `RbacMatrixTest`, `DocumentAccessPolicyTest`                                  |
| Mandanten und Prompts        | Organisationsgebundene Abfragen                                  | `TenantIsolationTest`, `PostgresIntegrationTest`, `PromptTenantIsolationTest` |
| Menschliche Freigabe         | Dokumentations- und Kommunikationsdienste                        | `AiDocumentationFlowTest`, `DocumentAccessPolicyTest`                         |
| Externe KI-Freigabe          | Prüfung vor Anbieteraufruf                                       | `CommunicationConsentTest`, `DataPrivacyTest`                                 |
| Sichtbarer Mock-Fallback     | Profil-/Env-Konfiguration und Audit                              | `AiFallbackTest`                                                              |
| KI-Antwortprüfung            | `OpenAiChatClientSupport`, `AiProviderErrors`                    | `ChatResponseValidationTest`, `ProviderResponseSimulationTest`                |
| Prompt-Injection-Härtung     | `PromptInjectionGuard`                                           | `PromptInjectionGuardTest`, `InjectionFlowTest`                               |
| Audit und Löschung           | Auditdienste, `PatientPurgeService`                              | `AuditLogServiceTest`, `PatientPurgeServiceTest`                              |
| Prompt-Inhalte serverseitig  | `PromptCatalog`, Metadaten-API                                   | `AdminApiSecurityTest`, `ArchitectureTest`                                    |
| Exponierte Betriebsendpunkte | Security- und Spring-Konfiguration                               | `ActuatorExposureTest`, `SwaggerEnabledTest`                                  |
| Startprüfung                 | `ProductionGuard`                                                | `ProductionGuardTest`, `ProductionStartupTest`                                |
| Neue Adapter                 | Organisations- und Protokollprüfungen                            | `GoogleCalendarTest`, `GoogleCalendarClientTest`, `ProviderEventsTest`        |

Die genaue Ausführung und Voraussetzungen stehen in [DEVELOPMENT.md](DEVELOPMENT.md). Mock-/HTTP-Simulationen
ersetzen keine Anbieter-Liveabnahme.

## Prompt-Injection und Modellantworten

Freitext ist nicht vertrauenswürdig. Die externen Clients trennen Systemregeln und Eingabedaten, setzen einen
festen Sicherheitsvorspann und rahmen die Daten mit neutralisierten Delimitern. Ein Scan sucht wortwörtliche
Prompt-Überlappungen und bestimmte Freigabebehauptungen; Auffälligkeiten werden als `AI_INJECTION_SUSPECTED`
ohne Inhaltskopie auditiert.

Der Scan ist eine Heuristik und kein vollständiger Blockierfilter. Er erkennt keine beliebige sinngemäße
Offenlegung. Das Modell kann weiterhin falsche oder manipulierte Inhalte erzeugen. Deshalb erzeugt KI
ausschließlich Entwürfe; Freigabe erfordert eine ausdrückliche berechtigte Aktion. Antworten werden zusätzlich
auf fehlenden Inhalt, Ablehnung, Abbruch und Größenlimits geprüft.

## Pseudonymisierung und personenbezogene Daten

`Pseudonymizer` bildet stabile Patientenreferenzen per HMAC-SHA256 und ersetzt bekannte Namen, Kontaktangaben
sowie weitere erkannte Identifikatoren. Der Modus heißt `ANONYMIZE`, bietet aber nur eine begrenzte
Pseudonymisierung. Schreibvarianten, Dritte im Text und indirekte Identifizierbarkeit können verbleiben. Mit
Datenbankwissen sind Referenzen weiterhin zuordenbar.

Der Modus `IDENTIFIABLE` kann Klartext übertragen und benötigt eine gesonderte Freigabe. Schlüsselwechsel
erzeugen neue Pseudonyme für neue Dokumente; bestehende Inhalte werden nicht automatisch umgeschrieben.
Portal-KI erfordert zusätzlich eine widerrufbare patientenbezogene Freigabe für den vorgesehenen Anbieter.

Logs verwenden strukturierte Felder wie `requestId`, `tenantId` und Benutzerbezug. Neue Logstellen auf Inhalte
und Secrets prüfen; aus der Architektur folgt keine Garantie, dass beliebige Drittanbieterfehler oder künftige
Logänderungen unbedenklich sind.

## Audit und Aufbewahrung

Der Audit benötigt `AUDIT_READ` und ist organisationsgebunden. Standardmäßig nutzt ihn der Administrator;
Therapeuten und Mitarbeiter haben die eigene Aktivitätsansicht.

| Feldgruppe              | Inhalt                                    | Einordnung                                                          |
| ----------------------- | ----------------------------------------- | ------------------------------------------------------------------- |
| Organisation und Objekt | Organisations-ID, Entitätstyp und ID      | Im Zusammenhang potenziell zuordenbar                               |
| Akteur                  | Login-Name und Benutzer-ID                | Personenbezogener Betriebsnachweis                                  |
| Patientenreferenz       | `patient_id`, keine Klarname-Rehydrierung | Pseudonymer Personenbezug                                           |
| Aktion und Zeitpunkt    | Fachaktion und Zeitstempel                | Im Kontext personenbezogen                                          |
| KI-Metadaten            | Modell und Promptlabel                    | Kein Prompttext; Teil des Vorgangsnachweises                        |
| Details                 | Begrenzte ID-basierte Angaben             | Keine Gesundheitsinhalte oder Secrets; neue Schreibstellen reviewen |

API-seitig sind Einträge append-only; direkte DB-Administration ist damit nicht technisch ausgeschlossen. Kein
allgemeines Versprechen lückenlos protokollierter Lesezugriffe ableiten. Patient-Purge entfernt
patientenbezogene Auditzeilen und hinterlässt einen Lösch-Tombstone. Das Audit ist daher auch kein
unveränderliches Vollarchiv sämtlicher früherer Inhalte.

`AUDIT_RETENTION_DAYS` hat den technischen Default 2555; dies ist keine fachlich festgelegte Frist. Cleanup
wird über `AUDIT_CLEANUP_CRON` konfiguriert und ist ohne Aktivierung deaktiviert. Backupaufbewahrung ist
separat zu regeln.

## Offene Betriebsrisiken

- **Mehrere Instanzen:** gemeinsames Ratenlimit über Redis konfigurieren; den separaten lokalen JWT-Widerruf
  berücksichtigen.
- **Authentifizierung:** keine Gerätebindung oder umfassende Anomalieerkennung; Passwort- und
  Kontowiederherstellung organisatorisch prüfen.
- **Privilegierter Datenzugriff:** keine allgemeine Feldverschlüsselung und keine Ende-zu-Ende-Verschlüsselung
  der Fachdaten. Datenbank, Host und Backupzugriff absichern.
- **Demo-Speicherung:** private Eingaben liegen im Browser; Pilot verwendet Serverentwürfe mit
  24-Stunden-Ablauf. Frühere Demo-Daten werden durch einen Profilwechsel nicht automatisch bereinigt.
- **Gemeinsame Konfiguration:** Anbieterregister und Kilo-Modellauswahl sind installationsweit; Prompts und
  Evaluationen sind mandantiert.
- **Externe Dienste:** Konten, Vertragslage, Modellqualität und tatsächliche Datenverarbeitung gesondert
  prüfen.
- **Backup und Monitoring:** vorhandene Skripte belegen keinen eingerichteten Zeitplan, Offsite-Transfer oder
  erreichbaren Alarmempfänger.
- **Qualitätsnachweis:** automatische Tests ersetzen keine unabhängige Sicherheitsprüfung und keine
  therapeutische Abnahme.

Verantwortliche, Entscheidungen und Nachweise werden in [GO-LIVE.md](GO-LIVE.md) und dem
[Übergabeprotokoll](QME-TECHNICAL-HANDOVER.md) zusammengeführt.
