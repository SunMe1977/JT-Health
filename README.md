# JT Health

[![CI](https://github.com/SunMe1977/JT-Health/actions/workflows/ci.yml/badge.svg)](https://github.com/SunMe1977/JT-Health/actions/workflows/ci.yml)

JT Health ist ein Prototyp für Physiotherapiepraxen: Patienten und Termine verwalten, Behandlungsnotizen
erfassen und daraus KI-gestützte Dokumentationsentwürfe erstellen. Fachpersonen prüfen, bearbeiten und
genehmigen die Entwürfe; das System protokolliert die wesentlichen Aktionen.

**Status: technischer PoC mit separatem Pilotkandidaten.** Bis zur dokumentierten fachlichen, betrieblichen
und datenschutzfachlichen Freigabe ausschließlich synthetische Daten verwenden. Vorhandener Code, erfolgreiche
Tests und ein laufender Demo-Server sind unterschiedliche Nachweise. Dieses Repository begründet keine
Zertifizierung oder Konformitätsaussage.

[Dokumentation](docs/README.md) · [Benutzerhandbuch](docs/benutzerhandbuch.md) ·
[Entwicklung](docs/DEVELOPMENT.md) · [Betrieb](docs/OPERATIONS.md) ·
[Übergabe](docs/QME-TECHNICAL-HANDOVER.md) · [Offene Freigaben](docs/GO-LIVE.md)

## Was der Prototyp enthält

| Bereich                       | Im Code vorhanden                                                                       | Grenze                                                                           |
| ----------------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Praxisablauf                  | Patienten, Termine, Notizen, Dokumentationsentwürfe und Freigaben                       | Fachliche Prüfung bleibt erforderlich                                            |
| KI-Dokumentation              | Mock, Kilo und DeepSeek; Prompt-Versionen, Modellauswahl und Evaluation                 | Externe Anbieter benötigen eigene Zugänge und Freigaben                          |
| Spracheingabe                 | Mikrofontest, Browser-Spracherkennung und selbst gehostetes Whisper                     | Whisper ist in der Demo optional; Browser-Erkennung hat einen eigenen Datenfluss |
| Zugriff                       | Mitarbeiterkonten, Rollen, individuelle Rechte und Mandantentrennung                    | Persönliche Konten und Zugangsübergabe sind zu organisieren                      |
| Nachvollziehbarkeit           | Audit, Modell-/Prompt-Metadaten, Entwurfs- und Versionskontrollen                       | API-Schutz des Audits ersetzt keinen manipulationssicheren Archivbetrieb         |
| Patientenportal               | Einladungen, Unterlagen und persönliche Freigaben; optional PDF/OCR                     | Identitätsprüfung und fachliche Abnahme bleiben erforderlich                     |
| Integrationen                 | Sandbox, optionaler Referenzanbieter und Anbieter-Vorlagen                              | Simulation ist keine reale Buchung oder Zahlung                                  |
| Reale Adapter im Arbeitsstand | Signierte Ereignisse von Stripe, Cal.com und Svix                                        | Konten, Konfiguration und Live-Abnahme separat erforderlich                      |
| Pilotbetrieb                  | Getrennter Stack, Admin-MFA, private Serverentwürfe, Release-/Backup-/Monitor-Werkzeuge | Externe Freigaben und Betriebsnachweise bleiben offen                            |

Der Integrationsumfang steht unter [Integration Studio](docs/INTEGRATIONS.md). Lokale Änderungen müssen vor
Übergabe oder Pilotrelease mit dem freigegebenen Commit abgeglichen werden.

## Demo lokal starten

Voraussetzung: Git und Docker mit Compose v2, einschließlich `up --wait`. Alle folgenden Befehle laufen im
Repository-Hauptverzeichnis. Der erste Build benötigt Netzwerkzugriff für Images und Abhängigkeiten.

### 1. Konfiguration anlegen

Nur wenn noch keine `.env` existiert, die Vorlage kopieren:

```powershell
# PowerShell
Copy-Item .env.example .env
```

```sh
# Bash
cp .env.example .env
```

In `.env` für eine Demo ohne externe KI die folgenden Werte setzen. Die beiden Geheimnisse selbst erzeugen;
Platzhalter nicht unverändert übernehmen.

```dotenv
DB_PASSWORD=<eigener-zufaelliger-Wert>
JWT_SECRET=<eigener-zufaelliger-Wert-mit-mindestens-32-Zeichen>
SPRING_PROFILES_ACTIVE=postgres,demo
AI_PROVIDER=mock
```

**Wichtig:** Die Vorlage enthält `AI_PROVIDER=kilo` und Beispielschlüssel. Ein kopiertes Beispiel ist kein
gültiger Anbieterzugang. Für den lokalen Einstieg ausdrücklich `mock` wählen. Eine vorhandene Datenbank behält
ihr beim Anlegen gesetztes Passwort.

### 2. Starten und prüfen

```sh
docker compose up -d --build --wait
docker compose ps
```

| Einstieg                 | Adresse                                                 |
| ------------------------ | ------------------------------------------------------- |
| Oberfläche               | <http://localhost:5173>                                 |
| Health über das Frontend | <http://localhost:5173/healthz>                         |
| Backend-Health direkt    | <http://localhost:8095/actuator/health>                 |
| PostgreSQL vom Host      | `127.0.0.1:5433` (`DB_HOST_PORT` überschreibt den Port) |

Die Compose-Ports sind an Loopback gebunden. Die Demo-Benutzer heißen `admin`, `therapeut` und `mitarbeiter`;
die ausschließlich synthetischen Testzugänge stehen in [den E2E-Helfern](frontend/e2e/helpers.ts).
Individuelle Betriebszugänge gehören nicht in die Dokumentation.

### 3. Den Fachablauf ausprobieren

1. Als Therapeut anmelden und einen synthetischen Patienten öffnen.
2. Eine Notiz erfassen und speichern oder in die KI-Eingabe übernehmen.
3. Einen Dokumentationsentwurf erzeugen. Mit `mock` wird kein externer KI-Dienst aufgerufen.
4. Ausgangsnotiz und Entwurf vergleichen, bearbeiten und ausdrücklich freigeben oder ablehnen.
5. Als Administrator die zugehörigen Audit-Einträge prüfen.

Für einen begleiteten Termin: [Review in 30 Minuten](docs/REVIEW.md).

### 4. Stoppen

```sh
docker compose down
```

Die Datenvolumes bleiben erhalten. `down -v` und `make demo-reset` löschen Daten und sind kein gewöhnlicher
Start- oder Reparaturschritt.

## Demo und Pilot unterscheiden

| Variante                     | Einstieg                                             | Eigenschaften                                                                                           |
| ---------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Lokale Demo                  | `compose.yaml`                                       | Standardprofil `postgres,demo`, UI 5173, Backend 8095, DB 5433                                          |
| Technischer Produktionsmodus | `compose.yaml` + `compose.prod.yaml`                 | Ohne Demo-Seeds, Startprüfung für Secrets, Provider und HTTPS-Origins; keine automatische Pilotfreigabe |
| Isolierter Pilotkandidat     | `compose.pilot.yaml` über `scripts/pilot-release.py` | Eigenes Projekt und eigene Volumes, UI 15174, Backend 18096, MFA und feste Image-IDs                    |

**Die Pilotdatei nicht mit `compose.yaml` kombinieren.** Das Entfernen des Demo-Profils entfernt keine bereits
eingespielten Demo-Daten. Die Piloteinrichtung beginnt mit einem eigenen Datenbestand:
[PILOT.md](docs/PILOT.md).

## Technik und Repository

```text
Browser → React / nginx → Spring Boot → PostgreSQL
                              ├─ Kilo oder DeepSeek       optional, extern
                              ├─ Whisper                  selbst gehostet
                              └─ Integrationsdienste      separat konfiguriert
```

| Pfad                                       | Zweck                                                          |
| ------------------------------------------ | -------------------------------------------------------------- |
| [frontend/](frontend/)                     | React, TypeScript und Vite; UI, Unit-Tests und Playwright      |
| [backend/](backend/)                       | Java 21 / Spring Boot 3.5; API, Fachlogik, Security und Flyway |
| [whisper/](whisper/)                       | CPU-basierte Transkription mit faster-whisper                  |
| [document-worker/](document-worker/)       | Optionaler lokaler PDF-/OCR-Dienst                             |
| [reference-provider/](reference-provider/) | Optionaler simulierter Anbieter für Integrationstests          |
| [scripts/](scripts/)                       | Deployment, Prüfung, Backup und Wiederherstellung              |
| [ops/pilot/](ops/pilot/)                   | Vorlagen für Pilot-Betriebsaufgaben                            |
| [docs/](docs/README.md)                    | Bedienung, Architektur, Betrieb und Freigaben                  |
| [kubernetes/](kubernetes/README.md)        | Beispielmanifeste; kein Nachweis eines eingerichteten Clusters |

## Entwicklung und Prüfungen

Die [Entwicklungsanleitung](docs/DEVELOPMENT.md) beschreibt Java 21, Node.js 22, Ports, Umgebungsvariablen und
reproduzierbare Prüfungen für PowerShell und Bash.

- Backend: Maven Wrapper, JUnit, ArchUnit und PostgreSQL-Testcontainers.
- Frontend: TypeScript, ESLint/Prettier, Vitest und Playwright.
- Betrieb: Pilot-Preflight, Backup-/Restore-Prüfung und simulierte Deploymenttests.
- CI: [Workflowdefinition](.github/workflows/ci.yml); Ergebnisse für den betreffenden Commit prüfen.

Keine festen Testzahlen als aktuellen Qualitätsnachweis verwenden. Historische Ergebnisse stehen mit Datum in
den Pilotunterlagen; ein neuer Release benötigt neue Nachweise.

## Betrieb und Übergabe

Die [Betriebsanleitung](docs/OPERATIONS.md) enthält Startdiagnose, Backup, Wiederherstellung und
Deploymentgrenzen. Die [Konfigurationsreferenz](docs/CONFIGURATION.md) erklärt, welche Werte Compose
tatsächlich an Container übergibt.

Ein ChatGPT-/Codex-Entwicklungssitz ist keine Laufzeitabhängigkeit der Anwendung. Kilo-/DeepSeek-Zugänge
werden separat vom Backend genutzt; selbst gehostetes Whisper benötigt keinen OpenAI-API-Schlüssel. Hosting,
Domain, Datenbank und optionale Integrationen bleiben unabhängig davon zu betreiben.

Für die vollständige Übergabe: [Code, Konten, Dienste und offene Aufgaben](docs/QME-TECHNICAL-HANDOVER.md).
Für einen Praxispilot: [Freigabematrix](docs/GO-LIVE.md).
