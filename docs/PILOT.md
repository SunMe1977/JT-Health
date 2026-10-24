# Pilotkandidat 0.2.0-pilot.1

[Dokumentation](README.md) · [Betrieb](OPERATIONS.md) · [Konfiguration](CONFIGURATION.md) ·
[Freigabematrix](GO-LIVE.md)

Technischer Pilotkandidat. Bis zur dokumentierten fachlichen, betrieblichen und datenschutzfachlichen Freigabe
ausschließlich synthetische Daten. Dies ist keine Konformitäts- oder Sicherheitszertifizierung.

## Betriebsgrenze

`compose.pilot.yaml` ist ein eigenständiger Stack und wird nicht mit `compose.yaml` kombiniert. Die
Releasewerkzeuge verlangen einen sauberen Checkout des Manifest-Commits sowie passende lokale Images.
Zusätzliche Integrations-Overlays sind nicht automatisch Bestandteil des Release-Manifests; ihre Images,
Konfiguration und Tests müssen gesondert in einen freigegebenen Betriebsweg aufgenommen werden.

Die folgenden Implementierungsangaben sind von den datierten historischen Prüfergebnissen am Ende dieser Seite
zu unterscheiden. Aktuelle CI-Ergebnisse und die tatsächlich eingerichtete Zielumgebung bei jeder Freigabe neu
nachweisen.

## Enthalten

- Eigener Compose-Stack `compose.pilot.yaml`, Projekt `jt-health-pilot`, separate Datenbank und
  Whisper-Volumes, nur Loopback-Ports 15174/18096. Die Demo wird nicht umgestellt oder kopiert.
- Produktionsprüfung, normale Flyway-Validierung, keine Demo-Seeds; zusätzliche Startprüfung verweigert
  Datenbanken mit bekannten Demo-Migrationen.
- Refresh-Cookies gelten für `/api` und erreichen damit auch `/api/v1/auth/refresh`; alte Cookie-Pfade werden
  beim Login/Logout entfernt.
- MFA für Administratoren, optional auch andere provisionierte Konten. TOTP nach RFC 6238, sechs Ziffern, 30
  Sekunden, Toleranz ein Zeitschritt. Permanente atomare Replay-Sperre in PostgreSQL; nach gültigem Passwort
  maximal ein MFA-Versuch pro fünf Sekunden je Konto. Kein Token vor erfolgreicher MFA. Alte oder nach
  Schlüsselrotation ungültige Admin-Access-/Refresh-Tokens werden abgewiesen.
- Pilot-Frontend: keine Demo-Anmeldehinweise, Sperre nach 15 Minuten ohne Eingabe mit vorheriger Warnung,
  private Notiz-/KI-Entwürfe auf dem Server maximal 24 Stunden. Abmelden entfernt alle patientenbezogenen
  Browserkopien; private Serverentwürfe bleiben bis zum Ablauf erhalten; andere Tabs werden gesperrt und
  verspätete Schreibversuche abgewiesen. Einstellungen bleiben bestehen. Refresh-Tokens im Piloten laufen nach
  15 Minuten ohne Erneuerung ab.
- Pilotentwürfe werden jetzt benutzergebunden auf dem Server gespeichert; im Browser verbleibt nur ein
  Arbeitsspeicher-Cache. Serverseitiger Ablauf nach 24 Stunden, Revisionsprüfung und Löschkette sind
  implementiert. Die Demo behält ihre lokale Speicherung. Übergang, Offline-Verhalten und verbleibende
  Betriebsanforderungen: [Go-live-Arbeitsstand](GO-LIVE.md).
- Release-Images werden per unveränderlicher Image-ID und Commit-Label festgehalten. Builds verlangen einen
  sauberen Commit und erfolgreiche CI-/Security-Läufe für genau diesen Commit. Kein Build beim Deployment.
- Verschlüsselte Backups mit zusätzlichem HMAC-SHA256 über den verschlüsselten Inhalt. Offsite-Kopie zwingend
  bei Pilot-Backups. Restore prüft HMAC vor Entschlüsselung und bricht bei Datenbankfehlern ab.
- Externer HTTPS-Monitor für `/healthz` und `/version.json`: Alarm nach drei Fehlern, einmalige Entwarnung,
  erneuter Zustellversuch bei Webhookfehler. Optional lokale Prüfung des letzten erfolgreichen Offsite-Backups
  (maximal 26 Stunden).
- Verpflichtende Semgrep-Prüfung mit OWASP-Regeln (Fehler-Schweregrad blockiert; keine Codeübertragung).
  CodeQL für Java, TypeScript und Python sowie Dependency-Review sind zusätzlich vorbereitet und über
  `CODEQL_ENABLED=true` aktivierbar, sobald GitHub Code Security für das private Repository freigeschaltet
  ist. Die API meldete am 30.09.2026 Code Scanning als nicht aktiviert. Diese Werkzeuge ersetzen keine
  unabhängige Sicherheitsprüfung.
- Admin-Oberfläche in Fachmodule aufgeteilt; Dokumentkarten, Kommunikation und Berechtigungsansicht aus dem
  Patienten-Workspace ausgelagert.

## Einrichtung

Voraussetzungen: Docker/Compose mit `up --wait`, Python 3, OpenSSL, rsync, Git und authentifiziertes `gh`.
Linux-Betriebsverzeichnis mit sauberem Checkout des freigegebenen Commits. Keine Zugangswerte ins Repository
schreiben.

1. `.env.pilot.example` nach `/etc/jt-health/pilot.env` kopieren (0600), Betreiberwerte eintragen. Zufällige
   unabhängige Werte für DB, JWT, Pseudonymisierung und Backup verwenden. HTTPS-Domain und einen
   fachlich/datenschutzfachlich freigegebenen KI-Provider samt festem Modell wählen. Fehlende Werte nicht
   durch Demo-Zugangsdaten ersetzen.
2. MFA auf vertrauenswürdigem Betreiberrechner provisionieren:

   ```sh
   python3 scripts/provision-mfa.py --file /etc/jt-health/pilot-mfa.json --user pilot-admin --enrollment /etc/jt-health/pilot-admin.otpauth
   chown root:10001 /etc/jt-health/pilot-mfa.json
   chmod 640 /etc/jt-health/pilot-mfa.json
   ```

   Die lokale Enrollment-Datei enthält das Secret als `otpauth://`-URI. Privat an die identitätsgeprüfte
   Person übergeben und in einer Authenticator-App importieren; niemals einen öffentlichen QR-Code-Dienst
   verwenden. Nach bestätigter Einrichtung die Übergabedatei entfernen. Verschlüsselte Notfallkopie in einem
   getrennten Betreiber-Tresor aufbewahren. Serverzeit synchronisieren.

3. Nach erfolgreichen GitHub-Prüfungen:

   ```sh
   python3 scripts/pilot-release.py build
   python3 scripts/pilot-release.py deploy --manifest .pilot/releases/COMMIT/release.json --env-file /etc/jt-health/pilot.env
   ```

   Images und Manifest zusammen aufbewahren/exportieren. Rebuilds ersetzen kein bestehendes Release.
   `previous-release.json` hält den vorherigen Stand fest. `deploy` erstellt vor Updates eine verschlüsselte
   Offsite-Sicherung, wenn die Pilot-DB bereits läuft.

4. HTTPS-Reverse-Proxy ausschließlich auf `127.0.0.1:15174` richten. Kein direkter öffentlicher
   DB-/Whisper-/Backend-Port. Notizablauf, MFA, Logout in zwei Tabs und Wiederanmeldung über diese Adresse
   prüfen. Die Demo-Domain bleibt separat.
5. Täglich `pilot-release.py backup` mit Manifest und Env-Datei ausführen; wöchentlich
   `restore-check --dump PFAD` in eine Scratch-Datenbank. Vorlagen unter `ops/pilot/` nach Pfadprüfung als
   systemd-Units installieren und die Backup-/Restore-Timer aktivieren; Zeitplan und Alarmweiterleitung auf
   dem Betriebsrechner installieren und mit absichtlich fehlgeschlagenem Test nachweisen. Die Vorlage allein
   installiert keinen Zeitplan.
6. `pilot-monitor.py --url HTTPS-ADRESSE --state /var/lib/jt-health-monitor/state.json` minütlich auf einem
   zweiten Rechner ausführen. `ALERT_WEBHOOK_URL` als geschützte Umgebung setzen. Ein zusätzlicher Monitor auf
   dem Anwendungsrechner darf `--backup-dir PFAD` prüfen. Ein Monitor auf demselben Server kann dessen
   vollständigen Ausfall nicht zuverlässig melden.

## Wiederherstellung und Schlüsselrotation

Bei fehlgeschlagenem Upgrade zuerst Fehler und Schema-Version feststellen. Nicht automatisch eine alte
Anwendung über ein neues Schema starten. Anwendung anhalten, verschlüsseltes Backup inklusive `.hmac` und
`.sha256` prüfen und in einer separaten Instanz mit passendem Release wiederherstellen. Erst nach Inhalts- und
Funktionstest den HTTPS-Zugang umschalten. `restore.sh --force` ist ein ausdrücklich destruktiver
Wiederherstellungspfad und kein normaler Deployment-Schritt. Kein `docker compose down -v` am Pilot-Stack.

MFA-Verlust: Identität außerhalb der Anwendung prüfen, neuen individuellen Schlüssel provisionieren,
Konfigurationsdatei gesichert ersetzen und Backend neu starten. Alte Sessions passen danach nicht mehr zur
Schlüsselkennung. Die Schutzfunktion nicht zur Wiederherstellung abschalten. Administratoren vor
Rollenzuweisung provisionieren; ohne Eintrag scheitert ihre Anmeldung. Änderungen im Betreiberprotokoll ohne
Secrets erfassen.

JWT-Rotation meldet alle Access-Tokens ab; zusätzlich die Refresh-Sitzungen über den dokumentierten
Betreiberprozess widerrufen. Pseudonym-Schlüsselwechsel erzeugt neue Pseudonyme für künftige Dokumente;
vorhandene Dokumente werden nicht umgeschrieben. Backup-Passwörter getrennt versioniert im Tresor behalten,
bis alle zugehörigen Sicherungen abgelaufen sind. Infrastruktur- und KI-Zugangsschlüssel separat rotieren.

## Abnahme und offene externe Voraussetzungen

| Prüfung                                                                   | Nachweis / Verantwortliche                           | Freigabe |
| ------------------------------------------------------------------------- | ---------------------------------------------------- | -------- |
| Zieladresse, TLS, Alarmempfänger, Betriebsverantwortung                   | Betreiber                                            | OFFEN    |
| Täglicher verschlüsselter Offsite-Backup-Lauf und Alarmtest               | Betreiber                                            | OFFEN    |
| Restore auf separatem Ziel, gemessene Wiederherstellungszeit              | Betreiber                                            | OFFEN    |
| Provider, Datenflüsse, Aufbewahrung, Löschung, Verträge                   | Datenschutzverantwortliche                           | OFFEN    |
| Unabhängige Prüfung von Mandantengrenzen, Auth/MFA, Uploads und Sitzungen | Externe Security-Prüfung, OWASP ASVS als Prüfkatalog | OFFEN    |
| Deutsche Fachbegriffe, Dialekte, Negationen, Seiten und Zahlen            | Therapeutische Abnahme                               | OFFEN    |
| Lasttest mit vereinbarter Nutzer-/Aufnahmezahl und Antwortzeit            | Betreiber + Fachteam                                 | OFFEN    |

[pilot/clinical-cases.json](pilot/clinical-cases.json) enthält zwölf ausschließlich synthetische
Ausgangsfälle. Mit genau dem vorgesehenen Modell und Prompt erzeugte Antworten als JSON `{Fall-ID: Antwort}`
ablegen und `python3 scripts/evaluate-pilot.py outputs.json --report report.json` ausführen. Fehlende
Begriffe/auffällige Ergänzungen blockieren den automatischen Teil. Die Prüfung ist absichtlich konservativ;
auch ein grünes Ergebnis setzt `clinical_review=PENDING`. Fachpersonen prüfen jede Aussage, nicht nur
Schlüsselwörter. Für Whisper dieselben Fälle von verschiedenen Sprechern aufnehmen, mit Dialekt und
Hintergrundgeräuschen testen und insbesondere Negationen/Zahlen separat bewerten. Keine echte Patientensprache
für technische Testdaten sammeln.

Quellen: [RFC 6238](https://www.rfc-editor.org/rfc/rfc6238), [OWASP ASVS](https://owasp.org/projects/asvs),
[CodeQL Action](https://github.com/github/codeql-action).

## Historischer technischer Prüfstand vom 30.09.2026

Übernommene Ergebnisse des damaligen Implementierungsschritts; kein neuer Testlauf im Rahmen der
Dokumentationsüberarbeitung. Spätere Ergänzungen und Messungen sind in [GO-LIVE.md](GO-LIVE.md) getrennt
festgehalten.

- Gesamter Backend-Lauf nach MFA/Guard/Refresh-Änderungen: 409 Tests erfolgreich; danach 22
  Auth-/Cookie-/Startup-Tests erfolgreich für die zusätzliche Cookie-Pfadkorrektur und Startsperre.
- 192 Frontend-Tests erfolgreich, TypeScript und ESLint ohne Fehler, Pilot-Produktionsbuild erfolgreich.
  Sprachpakete inzwischen bedarfsgesteuert geladen; Praxis-Lastabnahme bleibt offen.
- Isolierter Docker-Stack mit frischer PostgreSQL-Datenbank, Produktionsmodus und MFA gestartet; keine
  Demo-Daten kopiert. Whisper gesund. KI-Provider im technischen Test auf einen nicht erreichbaren lokalen
  Endpunkt gerichtet, damit keine synthetischen Eingaben an externe Anbieter versendet werden.
- HTTPS-Browsertest: MFA-Pflicht, erfolgreicher MFA-Login, Refresh, Logout in zwei Tabs und vollständige
  Entfernung lokaler Entwürfe bestanden. Zwölf synthetische Notiz-/Dokumentabläufe auf Desktop/Mobil bestanden
  (KI-Antworten kontrolliert simuliert). Der separate MFA-Test läuft einmal auf Desktop; die doppelte mobile
  Ausführung wird ausdrücklich übersprungen.
- Tatsächlicher verschlüsselter Dump und HMAC-geprüfter Scratch-Restore der synthetischen Pilot-Datenbank
  erfolgreich; manipulierte Datei abgewiesen. Das ist noch kein Nachweis einer räumlich getrennten
  Offsite-Kopie.
- Monitor-Zustandsübergänge, Alarm-Deduplizierung und Backup-Authentifizierung lokal getestet. Keine Alarme
  versendet; Empfänger und Zieladresse sind noch festzulegen.

Diese technischen Ergebnisse ersetzen keine der oben als OFFEN gekennzeichneten externen Freigaben.

Semgrep-Ausnahme: `pilot-release.py` liest `docker compose ps` mit einer Argumentliste und `shell=False`. Der
feste Programmpfad/Subbefehl und der separat übergebene absolute Env-Dateipfad werden nicht als Shell-Code
ausgewertet. Der generische Befund `dangerous-subprocess-use-tainted-env-args` ist an genau dieser Stelle mit
Begründung ausgenommen. Die Betreiber-Konfigurationsdatei ist eine vertrauenswürdige Datei (0600), kein
Web-Input.

Die CI führt zusätzlich den vollständigen isolierten HTTPS/MFA-Container-Test aus (`pilot-integration`).
`scripts/prepare-pilot-verification.py` erzeugt dafür ausschließlich synthetische Zugangsdaten und einen
veröffentlichten RFC-Testschlüssel; diese Dateien sind niemals Pilot-Zugangsdaten für Anwender.
