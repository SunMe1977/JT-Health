# Go live und offene Freigaben

[Dokumentation](README.md) · [Pilot](PILOT.md) · [Betrieb](OPERATIONS.md) ·
[Übergabe](QME-TECHNICAL-HANDOVER.md)

Diese Matrix trennt technische Umsetzung von tatsächlicher Betriebs- und Fachfreigabe. Der öffentliche
Demo-Stack ist kein freigegebener Praxisbetrieb. Historische Prüfergebnisse des Implementierungsstands vom
30.09.2026 mit späteren Ergänzungen bleiben unten erhalten; sie bestätigen keinen aktuellen Live-Zustand.

Bei jeder Freigabe Commit, Zielumgebung, verantwortliche Person, Datum und Nachweis erfassen. Bis dahin
bleiben externe Freigaben offen. Für Integrationen gelten zusätzlich die [Adaptergrenzen](INTEGRATIONS.md).

## Technisch umgesetzt

- **Private Entwürfe im Pilotmodus:** Notiztexte, KI-Eingaben, Wiederaufnahmeinformationen und
  Entwurfsvarianten werden benutzergebunden auf dem Server gespeichert. Der Browser hält sie nur im
  Arbeitsspeicher. Jede Änderung benötigt eine bestätigte Serverantwort; offene oder fehlgeschlagene
  Sicherungen sind sichtbar und lösen beim Verlassen eine Browserwarnung aus. Bei Offline-Arbeit muss das
  Fenster offen bleiben. Die normale Demo behält ihre bisherige lokale Speicherung.
- **Konflikt- und Löschschutz:** Revisionen verhindern veraltete Überschreibungen und Löschungen. Private
  Entwürfe anderer Benutzer oder Mandanten sind nicht abrufbar. Sie verfallen nach 24 Stunden ohne Änderung,
  werden minütlich bereinigt und bei Patientenlöschung mitgelöscht. Höchstens 256 aktive Fassungen und 2048
  Datensätze je Benutzer begrenzen den Speicher. Bereits gelöschte Fassungen behalten bis zum Ablauf
  ausschließlich ihre Revisionskennung als Schutz vor verspäteten Schreibzugriffen.
- **Stammdaten:** Änderungen verlangen `expectedVersion`. Zwei Mitarbeitende können Kontaktfelder nicht mehr
  still überschreiben. Bei 409 bleibt die eigene Eingabe sichtbar. Ältere API-Clients müssen vor PATCH die
  aktuelle `contactVersion` lesen; fehlende Versionen ergeben 400.
- **Klinischer Export:** Administratoren mit allen betroffenen Leserechten können Stammdaten, Termine,
  Notizen, Dokumente und Kommunikation als versioniertes JSON exportieren. Der Vorgang ist mandantengebunden,
  auditierbar und gegen HTTP-Caching geschützt. Private Arbeitsentwürfe, Auditdaten und Backups sind
  ausdrücklich ausgeschlossen; dies ist noch keine vollständige datenschutzrechtliche Auskunft.
- **Startgeschwindigkeit:** Deutsch und Englisch stehen sofort bereit, 23 weitere Sprachpakete werden bei
  Bedarf nachgeladen. Bis ein Paket geladen ist, gilt die vorhandene Rückfallsprache. Fehler beim Nachladen
  führen nicht zu einer leeren Anwendung.
- **Betrieb:** `pilot-preflight.py` prüft die Betreiberkonfiguration ohne Geheimnisse auszugeben.
  Pilot-Deployments müssen diese Prüfung bestehen. `pilot-monitor.py` kann zusätzlich Restore-Alter und freien
  Speicher prüfen; Statusdateien werden atomar ersetzt. `pilot-release.py restore-check` protokolliert Dauer
  und Zeitpunkt. Doppelte oder unvollständig zitierte Env-Felder werden abgewiesen.
- **Prüfwerkzeuge:** `pilot-load-check.py` begrenzt Anfragen und Parallelität und akzeptiert standardmäßig nur
  lokale Ziele. Es prüft ausschließlich Health-Latenz, keine klinische Kapazität. Die CI prüft zusätzlich vier
  simulierte Deployment-/Rollback-Szenarien unter Linux.

## Die 15 Go-live-Punkte

| Punkt                    | Ohne externe Änderungen erledigter Teil                                                            | Noch erforderlich                                                                                                                      |
| ------------------------ | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 1 CI                     | Prüfungen und Release-Sperre im Repository vorhanden                                               | Erfolgreiche CI-Prüfungen für den exakten Release-Commit nachweisen                                                                    |
| 2 Pilotbetrieb           | Getrennter Stack und Konfigurationsprüfung                                                         | Domain, TLS, Betreiberwerte und individuelle Zugänge einrichten                                                                        |
| 3 Offsite                | Verschlüsselung, Authentifizierung und Pflichtziel im Backup-Ablauf                                | Getrenntes Backup-Ziel und Zeitplan aktivieren; tatsächlichen Transfer prüfen                                                          |
| 4 Wiederanlauf           | Scratch-Restore, Manipulationsprüfung und Zeitprotokoll                                            | Vollständiger Ersatzserver-Test samt RPO/RTO-Vereinbarung                                                                              |
| 5 Monitoring             | HTTPS-, Backup-, Restore- und Speicherprüfung                                                      | Externen Monitor und Alarmempfänger einrichten; Zustellung demonstrieren                                                               |
| 6 Browserdaten           | Serverseitige private Pilotentwürfe, keine dauerhafte Browserablage                                | Geräte-/Datenbank-/Backup-Schutz durch Betreiber prüfen; Browser- und XSS-Schutz bleiben nötig                                         |
| 7 Konten/MFA             | Admin-MFA, Rotation und bestehende Sitzungsprüfungen                                               | Persönliche Konten provisionieren; Identitätsprüfung bei Wiederherstellung und Ausscheiden organisatorisch proben                      |
| 8 Berechtigungen         | Automatisierte Rollen-, Mandanten-, Entwurfs- und Löschprüfungen                                   | Unabhängige Sicherheitsprüfung                                                                                                         |
| 9 KI-Datenfluss          | Provider- und Pseudonymisierungskonfiguration prüfbar                                              | Anbieter, Modell, Verträge und Datenfluss fachlich/datenschutzfachlich freigeben                                                       |
| 10 Whisper               | Isolierter Dienst und bestehende Recorder-/Fehlerprüfungen                                         | Repräsentative Aufnahmen, Dialekte, Störgeräusche und Fachabnahme                                                                      |
| 11 KI-Qualität           | Zwölf synthetische Fälle; Regressionstest des Prüfers; `clinical_review` bleibt PENDING            | Antworten des vorgesehenen Modells erstellen und fachlich bewerten                                                                     |
| 12 Löschung/Export       | Löschkette um private Entwürfe erweitert; administrativer klinischer JSON-Export mit Zugriffstests | Umfang vollständiger Auskunft, Aufbewahrung und Backup-Löschkonzept festlegen; zusätzliche Auskunftsbestandteile anschließend ergänzen |
| 13 Parallelität/Abbrüche | Dokument-, Notiz- und jetzt Stammdaten-/Privatentwurfs-Konfliktschutz; Wiederaufnahmeprüfungen     | Praxisabläufe mit vorgesehenen Nutzern abnehmen                                                                                        |
| 14 Last/Performance      | Sprachpakete getrennt; begrenztes lokales Lastwerkzeug                                             | Erwartete Nutzer-/Diktatzahl festlegen und reale Workflow-/Whisper-/KI-Kapazität messen                                                |
| 15 Betrieb/Updates       | Release-Gate, Betriebsanleitung und automatische Rollback-Simulation                               | Verantwortliche, Erreichbarkeit, Wartungsfenster und Ersatzserver-Probe festlegen                                                      |

## Historische Prüfergebnisse

Die folgenden Zahlen stammen aus dem damaligen Implementierungsbericht. Sie wurden bei der
Dokumentationsüberarbeitung nicht erneut ausgeführt und dürfen nicht als Ergebnis eines neueren Commits
verwendet werden:

- 419 Backend-Tests erfolgreich, einschließlich Zugriffsschutz, Entwurfsrevisionen, Ablauf/Löschung, Export
  und Stammdatenkonflikt.
- 196 Frontend-Tests erfolgreich; Coverage-Grenzen eingehalten. TypeScript, ESLint und Formatprüfung
  erfolgreich. Anschließende Aktualisierung der Variantenliste zusätzlich gezielt getestet.
- 13 HTTPS-Browserprüfungen erfolgreich; der doppelte mobile MFA-Test ist absichtlich übersprungen. Echter
  lokaler MFA-/Cookie-/Logout-Ablauf, serverseitige Wiederherstellung ohne Browserpersistenz und
  Konfliktauflösung zwischen zwei Fenstern geprüft. KI-Antworten in den zwölf Workflowfällen sind simuliert.
- Acht Betriebs-/Prüfwerkzeugtests und vier Linux-Deployment-/Rollback-Simulationen erfolgreich.
  Unvollständige Pilot-Beispielkonfiguration erwartungsgemäß abgewiesen.
- Verschlüsselter Backup-/Scratch-Restore der synthetischen Datenbank mit neuen Migrationen erfolgreich;
  manipulierte Sicherung abgewiesen. Kein Offsite-Transfer und kein vollständiger Ersatzserver-Test.
- Semgrep: 109 Regeln, 351 Dateien, keine blockierenden Befunde; die bestehende dokumentierte Ausnahme bleibt
  bestehen. `npm audit --omit=dev`: keine gemeldeten Laufzeit-Schwachstellen zum Prüfzeitpunkt.
- Haupt-JavaScript-Bundle: 1.211,69 → 380,03 kB (gzip 315,88 → 116,60 kB); Sprachpakete werden bei Bedarf
  geladen. Dies ist eine Build-Messung, keine Aussage zur realen Ladezeit.
- Lokaler Health-Test: 80 Anfragen bei Parallelität 4, keine Fehler, Median 15,87 ms, p95 54,82 ms. Keine
  Übertragung dieses Ergebnisses auf Diktat-/KI-Durchsatz oder den öffentlichen Server.

## Prüfungen reproduzieren

Anwendungsprüfungen stehen in [DEVELOPMENT.md](DEVELOPMENT.md). Die folgenden Betriebsprüfungen benötigen die
jeweils passende lokale oder konfigurierte Pilotumgebung:

```sh
python3 scripts/test-pilot-ops.py
python3 scripts/test-deploy-frontend.py  # Linux; ausschließlich simuliertes Docker
python3 scripts/pilot-preflight.py --env-file /etc/jt-health/pilot.env
python3 scripts/pilot-load-check.py --url http://127.0.0.1:15174 --requests 80 --concurrency 4
```

Die Preflight-Prüfung verändert keine Einstellung und bestätigt keine externe Freigabe. Die unvollständige
Beispieldatei muss erwartungsgemäß durchfallen. Auf Windows ersetzt der Dateimoduscheck keine Prüfung der
NTFS-Zugriffsrechte; das Deployment-Ziel ist Linux.

Für den zusätzlichen lokalen Monitor auf dem Anwendungsserver können
`--backup-dir /PFAD/.pilot/backups --restore-stamp /PFAD/.pilot/last-restore-check --disk-path /PFAD`
verwendet werden. Der externe Verfügbarkeitsmonitor läuft weiterhin unabhängig davon. Speicherwarnung: unter
10 % oder unter 2 GiB frei; Backup älter als 26 Stunden; Restore-Prüfung älter als acht Tage. Grenzwerte sind
technische Startwerte und noch keine vereinbarte Betriebszusage.

## Übergang und Einschränkungen

Der Pilotmodus entfernt alte Browserentwürfe beim Anmelden; bereits in der Demo vorhandene Entwürfe vorher
bewusst als Notizen speichern. Neue private Serverentwürfe bleiben nach Abmelden bis zum Ablauf verfügbar; der
Browsercache wird gesperrt/geleert. Backups können vorherige Entwurfsstände enthalten und benötigen eine
gesonderte Aufbewahrungsregel. Dies ist keine Ende-zu-Ende-Verschlüsselung: Datenbankzugriff und Serverbetrieb
müssen geschützt sein.

Migrationen V29 und V30 sind vorwärtsgerichtet. Vor einer Aktivierung Backup erstellen, Änderungen in der
getrennten Pilotumgebung prüfen und erst danach fachlich abnehmen. Keine automatische Rückmigration über eine
neue Datenbank.
