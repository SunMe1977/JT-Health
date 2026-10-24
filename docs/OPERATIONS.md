# Betrieb und Fehlerdiagnose

[Dokumentation](README.md) · [Konfiguration](CONFIGURATION.md) · [Pilot](PILOT.md) ·
[Übergabe](QME-TECHNICAL-HANDOVER.md)

Diese Anleitung beschreibt die Demo und die Grenzen der Betriebswerkzeuge. Für den isolierten Pilotstack gilt
zusätzlich [PILOT.md](PILOT.md). Befehle nur im richtigen Checkout und mit den zum Ziel gehörenden
Compose-Dateien ausführen.

## Zielsystem und Version feststellen

Nach Betreiberangabe vom 24.10.2026 liegt die Demo bei RackNerd in New York und ist unter
<https://jt-health.diskraptor.com> vorgesehen. Diese Angabe ist kein aktueller Verfügbarkeits-,
Konfigurations- oder Datenschutznachweis. Der aktive Commit, API-Anbieter, Whisper-Status und Kontozugriffe
sind am Zielsystem gesondert zu prüfen.

Für die Demo im Repository-Verzeichnis:

```sh
git status --short
git log -1 --format="%h %ad %s" --date=iso-strict
docker compose ps
docker compose images
curl -fsS http://127.0.0.1:5173/version.json
curl -fsS http://127.0.0.1:5173/healthz
```

`version.json` enthält einen Hash der Frontendquellen, Lockdatei und Vite-Konfiguration, nicht den
Backend-Commit. Im Pilotmanifest sind Commit und Image-IDs gemeinsam festgehalten. Die sichtbare Oberfläche
allein beweist daher keinen vollständigen Release-Stand.

Auf dem dokumentierten Server liegen weitere, unabhängige Stacks. `hc-sidecar-*`, HermesClawZero, Firefly und
Postarmory gehören nicht zu JT Health. Nur die zum geprüften JT-Health-Projekt gehörenden Dienste bearbeiten.

## Start und Deployment

| Ziel                         | Verfahren                                              | Hinweise                                                           |
| ---------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------ |
| Lokale Demo                  | [README-Schnellstart](../README.md#demo-lokal-starten) | Synthetische Daten und expliziter Mock-Modus                       |
| Frontend der Demo            | `scripts/deploy-frontend.sh`                           | Tests, Build, Versions-/Browsersmoke und Frontend-Rollback         |
| Backend der Demo             | Backup, Backendprüfungen, gezielter Build/Start        | Datenbankmigrationen vorher prüfen                                 |
| Technischer Produktionsmodus | `compose.yaml` + `compose.prod.yaml`                   | Startprüfung, noch keine Pilotfreigabe                             |
| Isolierter Pilot             | `scripts/pilot-release.py`                             | Sauberer, CI-geprüfter Commit, Manifest und Betreiberkonfiguration |

### Frontend der Demo

Auf dem konfigurierten Linux-Dockerhost, mit einem synthetischen Testkonto:

```sh
PUBLIC_BASE_URL=https://jt-health.diskraptor.com bash scripts/deploy-frontend.sh
```

Das Skript benötigt Linux mit `flock`, Docker Compose, curl, Node, installierte Frontend-Abhängigkeiten und
Playwright Chromium. Individuelle E2E-Zugangsdaten über die geschützte Prozessumgebung bereitstellen.
Einzelheiten und Testgrenzen: [Workflow-Deployment](WORKFLOW-DEPLOYMENT.md#frontend-bereitstellen).

`start.sh` enthält einen festen Serverpfad und startet/buildet den Stack. Es ist kein universeller lokaler
Einstieg und kein Ersatz für den Pilot-Releaseprozess.

### Backend der Demo

Vor Änderungen Backup und Schema-Version prüfen. Nach erfolgreichen Tests des Zielstands:

```sh
docker compose build backend
docker compose up -d --no-deps --wait backend
```

Bei aktivierten Overlays für alle Schritte dieselbe Dateikombination verwenden. Der Befehl führt beim
Backendstart Flyway aus; er ist kein reiner Prozessneustart. Alte Anwendungsversionen nicht ungeprüft auf ein
neueres Schema zurücksetzen.

## Fehler eingrenzen

| Beobachtung                      | Prüfen                                           | Nächster Schritt                                           |
| -------------------------------- | ------------------------------------------------ | ---------------------------------------------------------- |
| Oberfläche lädt, API liefert 502 | Backendzustand und Logs                          | Startfehler beheben, danach Health und Login testen        |
| Backend startet wiederholt neu   | Flyway, DB-Verbindung, ProductionGuard           | Ursache feststellen; kein pauschales Repair                |
| Anmeldung liefert 401            | Zugang, Kontostatus, Sitzung, im Pilot MFA       | Persönlichen Zugang oder MFA-Provisionierung prüfen        |
| Schreibzugriff liefert 403       | Effektive Rechte, Origin, externe KI-Freigabe    | Rechte und Konfiguration statt UI allein prüfen            |
| Änderung liefert 409             | Version, Zustand oder Idempotenzschlüssel        | Aktuellen Stand laden und Eingaben vergleichen             |
| Anfrage liefert 429              | Auth-/KI-/Adapter-Ratenlimit                     | `Retry-After` beachten; nicht blind wiederholen            |
| KI liefert Fehler                | Provider, Schlüssel, Modellkatalog, Einwilligung | Serverkonfiguration und Anbieterstatus prüfen              |
| Whisper nicht erreichbar         | Optionaler Dienst und interne URL                | Profil starten, Health abwarten, Aufnahme erneut versuchen |
| Browser zeigt alte Version       | `/version.json` und offene Entwürfe              | Erst Eingaben sichern, dann bewusst neu laden              |

### 502 auf der Demo-API

```sh
docker compose ps
docker compose logs --tail=100 backend db
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8095/api/auth/me
curl -fsS http://127.0.0.1:8095/actuator/health
```

Ohne Sitzung ist bei `/api/auth/me` **401** zu erwarten; dies bestätigt Erreichbarkeit und Zugriffsschutz
dieses Endpunkts. `000` bedeutet Verbindungsfehler, 502 typischerweise einen nicht erreichbaren Upstream. Bei
`FlywayValidateException` nach [MIGRATIONS.md](MIGRATIONS.md) vorgehen.

Nach Reparatur denselben Check über die tatsächliche HTTPS-Adresse wiederholen und einen synthetischen
Fachablauf prüfen. Logs vor Weitergabe auf Geheimnisse und personenbezogene Inhalte prüfen.

## Backup der Demo

Die Skripte laufen unter Bash auf dem Linuxziel und wählen standardmäßig `compose.yaml`. Bei erweitertem Stack
den korrekten Compose-Kontext sicherstellen. Backupwerte in der geschützten Prozessumgebung setzen; eine
Compose-`.env` wird von den Bash-Skripten nicht automatisch eingelesen.

```sh
bash scripts/backup.sh ./backups
bash scripts/restore.sh ./backups/DATEINAME.dump.enc
```

Vorher `DATEINAME` durch die tatsächlich geprüfte Sicherung ersetzen. Für verschlüsselte Sicherungen ist
`BACKUP_ENCRYPTION_PASSWORD` erforderlich.

- PostgreSQL-Custom-Dump mit `pg_restore --list`-Prüfung und `.sha256`.
- Mit Backup-Passwort: AES-256-CBC/PBKDF2 und zusätzlich `.hmac` zur Authentizitätsprüfung.
- Offsite: `BACKUP_OFFSITE_DEST` über rsync; nur verschlüsselte Sicherungen. Dump und beide Sidecars gemeinsam
  aufbewahren.
- Rotation: `BACKUP_KEEP_COUNT`, standardmäßig 14 lokale Dumps. Das definiert keine fachliche
  Datenaufbewahrung und keine automatische Offsite-Rotation.
- Ohne Passwort erlaubt das Demoskript einen unverschlüsselten lokalen Dump mit Warnung. Der Pilot erzwingt
  verschlüsselte, authentifizierte Sicherungen und ein Offsite-Ziel.

Der Prüf-Restore legt eine temporäre Datenbank `restorecheck_*` an, spielt die Sicherung ein, gibt Kennzahlen
beider Datenbanken aus und entfernt die temporäre Datenbank wieder. **Das Skript vergleicht die Zahlen nicht
automatisch auf Gleichheit.** Sie sind anhand von Backupzeitpunkt und zwischenzeitlichen Änderungen zu
beurteilen. Ein Exitcode 0 bestätigt keine fachliche Vollständigkeit.

Unter Windows keine Binärdumps durch PowerShell-Textumleitungen führen. Diese Anweisungen sind für Bash auf
dem Betriebsziel gedacht.

## Backup und Restore im Pilot

Den Wrapper verwenden, damit Projekt, Images, Env-Datei und strenge Backupregeln zusammenpassen. `COMMIT` und
`DATEINAME` vor Ausführung ersetzen:

```sh
python3 scripts/pilot-release.py backup \
  --manifest .pilot/releases/COMMIT/release.json \
  --env-file /etc/jt-health/pilot.env

python3 scripts/pilot-release.py restore-check \
  --manifest .pilot/releases/COMMIT/release.json \
  --env-file /etc/jt-health/pilot.env \
  --dump .pilot/backups/DATEINAME.dump.enc
```

Der Wrapper verlangt den sauberen Checkout des Manifest-Commits und die dazugehörigen lokalen Images auch für
diese Aktionen. Für Betrieb und Wiederherstellung diesen Stand verfügbar halten. Scratch-Restore,
Offsite-Transfer und Wiederanlauf auf einem Ersatzserver getrennt nachweisen:
[Restore-Protokoll](RESTORE-PROTOKOLL.md).

## Wiederherstellung und Rollback

`restore.sh <dumpfile> --force` stoppt das Backend und ersetzt die Zieldatenbank. Es ist ein destruktiver
Notfallpfad mit ausdrücklicher Bestätigung, kein normaler Deployment-Schritt. Der abschließende Healthcheck
des Skripts verwendet den Demoport 8095; für einen vollständigen Pilotwiederanlauf gilt das Verfahren aus
[PILOT.md](PILOT.md).

Vor einem echten Restore Zielprojekt, Sicherung, Sidecars, Schlüssel und zulässigen Datenverlust prüfen.
Bevorzugt auf einem separaten Ziel mit passender Anwendungsversion wiederherstellen, fachlich prüfen und erst
dann den Zugang umschalten. Frontend-Rollback setzt keine Datenbankmigration zurück.

## Regelmäßiger Betrieb

- Pilot: tägliches verschlüsseltes Offsite-Backup und wöchentlicher Scratch-Restore; Timer-Vorlagen unter
  `ops/pilot/` tatsächlich installieren und prüfen.
- Verfügbarkeit: unabhängiger HTTPS-Monitor auf einem zweiten Rechner, mit getesteter Alarmzustellung.
- Zusätzlich: Backup-Alter, Restore-Alter und freien Speicher überwachen. Technische Grenzwerte sind keine
  vereinbarte Betriebszusage.
- Konten und Schlüssel: Zuständigkeit, Widerruf, Rotation und sichere Wiederherstellung dokumentieren.
- Vor Pilotfreigabe: Ersatzserver-Probe, fachliche Bewertung, Datenschutzprüfung und unabhängige
  Sicherheitstests nach [GO-LIVE.md](GO-LIVE.md).
