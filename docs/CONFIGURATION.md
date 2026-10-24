# Konfiguration und Abhängigkeiten

[Dokumentation](README.md) · [Entwicklung](DEVELOPMENT.md) · [Betrieb](OPERATIONS.md)

Diese Referenz beschreibt die Konfiguration im Repository. Sie bestätigt weder aktive Serverwerte noch den
Kontostand eines Anbieters. Maßgeblich sind die verwendeten Compose-Dateien und die tatsächliche Umgebung des
Backendprozesses.

## Drei Konfigurationsebenen

1. **Spring:** `backend/src/main/resources/application*.yml` enthält Anwendungsdefaults. Ein direkt
   gestarteter Java-Prozess erhält Werte aus seiner Prozessumgebung.
2. **Compose:** `.env` dient zunächst der Variablenersetzung. Nur Einträge in `environment` oder einem
   eingebundenen `env_file` gelangen in den Container.
3. **Frontend:** `VITE_*` wird beim Build bzw. Vite-Start ausgewertet. Diese Werte sind öffentlich; keine
   Secrets dort eintragen.

Ein Eintrag in `.env` allein aktiviert keine beliebige Spring-Einstellung im Demo-Container. Für zusätzliche
Einstellungen eine gezielte Compose-Erweiterung verwenden. `docker compose config --quiet` prüft die
Zusammensetzung, ohne aufgelöste Secrets auszugeben. Ein vollständiges `docker compose config` oder
`docker inspect` kann Geheimnisse ausgeben und gehört nicht in Tickets.

## Betriebsarten und Ports

| Einstellung     | Direkt gestartetes Backend  | Demo `compose.yaml`             | Isolierter Pilot            |
| --------------- | --------------------------- | ------------------------------- | --------------------------- |
| Spring-Profil   | `postgres`                  | `postgres,demo`, überschreibbar | `postgres`, fest            |
| Anwendungsmodus | `dev`                       | `dev`, überschreibbar           | `production`                |
| Backendport     | 8080                        | Host 8095 → Container 8080      | Host 18096 → Container 8080 |
| Frontendport    | Vite 5173                   | Host 5173 → nginx 80            | Host 15174 → nginx 80       |
| PostgreSQL      | JDBC-Default localhost:5432 | Host 5433 → Container 5432      | Kein Host-Port              |
| Whisper         | Ohne URL nicht verfügbar    | Optionales Compose-Profil       | Bestandteil des Stacks      |
| Browserentwürfe | Frontendmodus maßgeblich    | Lokale Speicherung              | Private Serverentwürfe      |

Die Host-Ports in Compose sind an `127.0.0.1` gebunden. `DB_HOST_PORT`, `PILOT_BACKEND_PORT` und
`PILOT_FRONTEND_PORT` überschreiben die jeweiligen Mappings. Intern bleibt PostgreSQL auf 5432.

`compose.prod.yaml` ist eine Erweiterung der Demo-Basis mit Produktions-Startprüfung. `compose.pilot.yaml` ist
ein eigenständiger Stack. Der [Pilotrelease](PILOT.md) setzt zusätzlich feste Image-IDs, eine
Betreiber-Env-Datei und eine MFA-Datei voraus.

## Grundkonfiguration

| Variable                                         | Zweck / Verhalten                                                                                             |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `DB_PASSWORD`                                    | In Compose erforderlich; Initialpasswort einer neuen Datenbank. Änderung rotiert kein vorhandenes DB-Passwort |
| `DB_URL`, `DB_USERNAME`                          | JDBC-Verbindung; Compose setzt die interne Adresse selbst                                                     |
| `JWT_SECRET`                                     | Zufälliges Signiergeheimnis, mindestens 32 Zeichen; keine Beispielwerte im Betrieb                            |
| `SPRING_PROFILES_ACTIVE`                         | `postgres,demo` für synthetische Demo; `postgres` ohne Demo-Seeds                                             |
| `APP_ENV`                                        | `production` aktiviert den `ProductionGuard`; allein keine Betriebsfreigabe                                   |
| `BOOTSTRAP_ADMIN_PASSWORD`                       | Initialer Admin bei leerer Benutzertabelle; kein Passwort-Reset bestehender Konten                            |
| `BOOTSTRAP_ADMIN_USERNAME`, `BOOTSTRAP_ORG_NAME` | Bootstrap-Anpassungen; Weitergabe an den Prozess sicherstellen                                                |
| `CORS_ALLOWED_ORIGINS`                           | Erlaubte Origins; im Produktionsmodus tatsächliche HTTPS-Adressen                                             |
| `PSEUDONYM_SECRET`                               | Eigener HMAC-Schlüssel für Patientenreferenzen; im Produktionsmodus erforderlich                              |
| `SWAGGER_ENABLED`                                | Spring-Default `false`; direkte lokale Entwicklung kann `true` setzen                                         |

Der Demo-Compose-Stack reicht `SWAGGER_ENABLED` derzeit nicht weiter. Dass die Beispiel-`.env` den Wert
enthält, macht Swagger im Container noch nicht verfügbar.

## KI-Anbieter und Modellauswahl

| Provider   | Zugang             | Verhalten                                                          |
| ---------- | ------------------ | ------------------------------------------------------------------ |
| `mock`     | Keiner             | Lokaler Testentwurf, kein externer Modellaufruf                    |
| `kilo`     | `KILO_API_KEY`     | OpenAI-kompatibles Gateway; Modellkatalog und gespeicherte Auswahl |
| `deepseek` | `DEEPSEEK_API_KEY` | Separater Anbieter mit eigener Basis-URL und Modellkonfiguration   |

`AI_PROVIDER` wählt den Anbieter serverseitig. Ohne Überschreibung ist der Spring-/Compose-Default `mock`; die
Beispiel-`.env` setzt dagegen ausdrücklich `kilo`. Fehlende oder ungültige Schlüssel schalten den aktiven
Anbieter nicht automatisch um.

| Variable                                | Zweck                                                                                    |
| --------------------------------------- | ---------------------------------------------------------------------------------------- |
| `KILO_BASE_URL`, `DEEPSEEK_BASE_URL`    | Anbieterendpunkt; Defaults in `application.yml`                                          |
| `KILO_MODEL`, `KILO_MODELS`             | Startmodell und erlaubter Kilo-Modellkatalog                                             |
| `KILO_FREE_ONLY`                        | Default `true`; beschränkt die im Code akzeptierten Modellnamen auf Free-Kennzeichnungen |
| `DEEPSEEK_MODEL`                        | DeepSeek-Modell, Default `deepseek-chat`                                                 |
| `DEEPSEEK_CREDITS_EXHAUSTED`            | Manuell gesetzter Warnhinweis; fragt kein Guthaben ab                                    |
| `AI_FALLBACK_TO_MOCK`                   | Spring-Default `false`; Demo-Profil erlaubt ihn standardmäßig, Pilot erzwingt `false`    |
| `AI_PSEUDONYMIZATION_MODE`              | Default `ANONYMIZE`; Name bedeutet keine garantierte Anonymität                          |
| `AI_CONNECT_TIMEOUT`, `AI_READ_TIMEOUT` | Spring-Defaults 10.000 / 120.000 Millisekunden; zusätzliche Compose-Weitergabe nötig     |

Die Admin-Modellauswahl speichert das Kilo-Standardmodell in der Datenbank. `AI_PROVIDER_MANAGE` ist zum
Ändern erforderlich. Die Auswahl ersetzt weder den API-Schlüssel noch die serverseitige Anbieterwahl. Freie
Modellnamen garantieren keine dauerhafte Verfügbarkeit oder Kostenfreiheit; Kontostand und Vertragsbedingungen
sind beim Anbieter zu prüfen.

Externe KI benötigt die Praxisfreigabe. Portal-Zusammenfassungen haben zusätzlich einen eigenen
patientenbezogenen Freigabeschritt. Ein neuer europäischer Anbieter benötigt einen kompatiblen oder neu
implementierten Client, Tests und eine gesonderte Freigabe seines Datenflusses.

## Spracheingabe

| Funktion                | Verarbeitung                                           | Zugang                                             |
| ----------------------- | ------------------------------------------------------ | -------------------------------------------------- |
| Mikrofontest            | Tonpegel lokal im Browser, kein Upload                 | Mikrofonfreigabe                                   |
| Browser-Spracherkennung | Browserabhängig; möglicherweise externer Browserdienst | Nicht durch die Whisper-Konfiguration kontrolliert |
| Whisper                 | Audio über das Backend an den eigenen `whisper`-Dienst | Kein OpenAI-API-Schlüssel und kein ChatGPT-Sitz    |

Demo: Compose-Profil `whisper` aktivieren. `WHISPER_MODEL` hat den Default `base`, `WHISPER_THREADS` den
Default `2`. `WHISPER_URL` wird durch Compose zu `APP_WHISPER_URL` übersetzt; intern normalerweise
`http://whisper:8080`. Bei direkt gestartetem Backend `APP_WHISPER_URL` selbst setzen.

Der erste Whisper-Start lädt Modelldateien. Das ist vom späteren Audio-Upload zu unterscheiden. Grenzen und
Bedienung: [Workflow](WORKFLOW-DEPLOYMENT.md#whisper).

## Optionale Integrationen

| Erweiterung                      | Konfiguration                                                                          | Dokumentation                             |
| -------------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------- |
| Redis für gemeinsame Ratenlimits | Profil `redis`, `RATELIMIT_STORE=redis`, `REDIS_HOST=redis`                            | [Sicherheit](security-architecture.md)    |
| Referenzanbieter und PDF/OCR     | `compose.integrations.yaml`, eigene `REFERENCE_PROVIDER_KEY` und `DOCUMENT_WORKER_KEY` | [Referenzanbieter](REFERENCE-PROVIDER.md) |
| Google Calendar                  | `compose.google-calendar.yaml` und geschützte `.env.google-calendar`                   | [Google Calendar](GOOGLE-CALENDAR.md)     |
| Stripe / Cal.com / Svix          | `compose.provider-events.yaml` und geschützte `.env.provider-events`                   | [Anbieterereignisse](PROVIDER-EVENTS.md)  |

Google benötigt OAuth-Client-ID, Client-Secret, öffentliche HTTPS-Origin und einen eigenen
Verschlüsselungsschlüssel. Die Event-Empfänger benötigen verbindungsspezifische Webhook-Signaturschlüssel.
Diese sind nicht mit allgemeinen API-Schlüsseln austauschbar.

`WEBHOOK_URL` ist eine verbliebene Legacy-Einstellung; der frühere globale Versand wird nicht mehr verwendet.
Maßgeblich sind die mandantengebundene Outbox und die dokumentierten Adapter.

## Betrieb und Geheimnisse

Backupwerte (`BACKUP_ENCRYPTION_PASSWORD`, `BACKUP_OFFSITE_DEST`, `BACKUP_KEEP_COUNT`) werden von den
Betriebsskripten gelesen. Die Pilotwerkzeuge laden ihre Betreiberdatei selbst; die normalen Bash-Backups
benötigen diese Werte in ihrer Prozessumgebung. `.env` nicht unkontrolliert als Shell-Code ausführen.

Ein ChatGPT-/Codex-Sitz dient der Entwicklung. Das Backend verwendet davon getrennte Anbieter-API-Zugänge. Vor
Kündigung eines Zugangs dessen tatsächliche Nutzung und Kontoinhaberschaft prüfen; Details zur Übergabe stehen
in [QME-TECHNICAL-HANDOVER.md](QME-TECHNICAL-HANDOVER.md).
