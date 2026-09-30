# Notiz- und Dokumentationsworkflow

„Notiz anlegen“ öffnet ein Dialogfenster. Der Text wird bei jeder Änderung im Browser auf diesem Gerät gesichert, getrennt nach Praxis, Benutzer und Patient. Schließen und erneutes Laden erhalten den Entwurf. Andere Geräte erhalten ihn nicht. „Notiz speichern“ überträgt ihn an den Server; erst nach erfolgreicher Antwort wird der lokale Entwurf entfernt. Ein Speicherfehler bleibt sichtbar, der Text bleibt erhalten. „Entwurf verwerfen“ löscht ihn nach Bestätigung.

„Speichern und Dokumentation vorbereiten“ sowie „Dokumentation daraus erstellen“ übernehmen die Notiz ins KI-Eingabefeld. Bei vorhandener Eingabe fragt die App vor dem Ersetzen nach. Die KI wird erst mit „Entwurf erstellen“ aufgerufen. Im geöffneten Dokument stehen Ausgangsnotiz und Dokumentation nebeneinander; auf kleinen Bildschirmen untereinander. Die bestehenden Freigaberechte und die serverseitige Entwurfsfunktion bleiben maßgeblich.

Der Mikrofontest misst acht Sekunden lang nur den lokalen Tonpegel. Er überträgt und speichert kein Audio. Ein erkanntes Signal bestätigt das Mikrofon, nicht den Sprachdienst. Die eigentliche Spracheingabe verwendet weiterhin die Browser-Spracherkennung. Zusätzlich ist eine getrennte Whisper-Aufnahme für einen selbst gehosteten Dienst verfügbar (siehe unten).

Weitere Bedienhilfen: Strg+Enter bzw. ⌘+Enter im Notizfeld speichert ohne KI-Aufruf. Offline bleiben Eingaben lokal erhalten; die Server-Speicherknöpfe werden nach Wiederverbindung wieder aktiv. Der lokale Sicherungszeitpunkt ist sichtbar. Verwerfen lässt sich im noch offenen Fenster rückgängig machen, solange noch keine neue Eingabe erfolgt ist. Änderungen desselben Entwurfs in einem anderen Tab werden als Konflikt angezeigt; erst die bewusste Auswahl einer Fassung erlaubt weiteres Speichern. Das ist ein Browser-Schutz, keine atomare geräteübergreifende Sperre.

Nach erfolgreichem Server-Speichern verhindert ein Fehler beim Entfernen des lokalen Entwurfs erneutes Senden. Schließen versucht die Bereinigung erneut; ein inzwischen neuer Entwurf aus einem anderen Tab wird erhalten. Dialoge sperren das Scrollen des Hintergrunds und Escape schließt nur den obersten Dialog. Lange Ausgangsnotizen sind per Tastatur scrollbar und einklappbar. Die Mikrofonfreigabe wartet höchstens 15 Sekunden, die Versionsprüfung höchstens 8 Sekunden; anschließend kann erneut versucht werden.

## Bereitstellung auf dem Docker-Host

```bash
PUBLIC_BASE_URL=https://jt-health.diskraptor.com bash scripts/deploy-frontend.sh
```

Der Befehl führt die Workflow-Komponententests aus, baut und startet ausschließlich das Frontend und prüft anschließend die laufende Version und das Notizfenster mit Playwright auf Desktop und Mobilansicht. Der Smoke-Test speichert keine Patientennotiz und ruft keine KI auf. Er tippt einen synthetischen lokalen Entwurf, lädt die Seite neu und verwirft den Entwurf wieder. Auch `start.sh` ruft die Prüfung nach dem Stack-Start auf. Ein Fehler beendet das Skript mit einem Fehlercode; bei fehlgeschlagenem Build, Start oder Smoke-Test stellt das Skript das zuvor laufende Frontendimage wieder her und prüft dessen Versionsdatei. Der Deploymentbefehl endet weiterhin mit einem Fehlercode. Ohne vorherigen Container ist kein Rollback möglich.

Voraussetzungen auf dem Host: Node.js, installierte Frontend-Abhängigkeiten (`npm ci` in `frontend`), Playwright Chromium und Docker Compose. `E2E_THERAPEUT_USER` und `E2E_THERAPEUT_PASSWORD` setzen das Testkonto; ohne sie gelten die vorhandenen Demo-Fallbacks aus `frontend/e2e/helpers.ts`. Auf einem System ohne Demo-Konten müssen diese Variablen gesetzt sein. Das Konto benötigt Patientenzugriff und Notizrechte; mindestens ein zugänglicher Patient ist erforderlich. Keine Zugangsdaten in Skripte oder Versionsdateien schreiben.

`bash scripts/verify-frontend.sh` prüft eine bereits laufende Bereitstellung. Oben in der App wird die Version angezeigt; „Version prüfen“ vergleicht die geöffnete Ansicht mit `/version.json`, ohne ungespeicherte Eingaben durch Neuladen zu verlieren. Die Build-Kennung wird aus Frontendquellen, Lockdatei und Vite-Konfiguration berechnet und erfasst auch noch nicht committete Änderungen. Unterschiedliche Quellstände erzeugen unterschiedliche Kennungen.

## Erweiterte Zuverlässigkeit

Notizen senden eine im lokalen Entwurf gespeicherte UUID als Idempotency-Key. Das Backend benötigt im aktuellen Repository Migration V26 (die ältere Serverlinie führte diese Änderung als V23) und die neue NoteService-Version; wiederholte und gleichzeitige Anfragen desselben Benutzers für denselben Patienten und Schlüssel liefern dieselbe Notiz. Andere Inhalte mit demselben Schlüssel werden mit 409 abgewiesen. Automatische HTTP-Retries erfolgen nur bei Lesezugriffen und Anfragen mit Idempotenzschlüssel. Allgemeine API-Aufrufe enden nach 20 Sekunden, KI-Generierung nach 120 Sekunden, Session-Refresh nach 10 Sekunden. Ein Timeout bedeutet bei Schreibzugriffen nicht sicher, dass nichts gespeichert wurde.

Neue lokale Notiz- und KI-Eingabeentwürfe erhalten 30 Tage Aufbewahrung seit der letzten Änderung; abgelaufene Daten werden beim nächsten Zugriff entfernt. Altdaten ohne Ablaufdatum werden nicht automatisch gelöscht. Unter „Lokale Entwürfe verwalten“ lassen sich Konfliktfassungen einsehen, übernehmen oder gezielt löschen. Notiz-Schreibvorgänge werden mit Web Locks serialisiert. Vor jedem Schreibvorgang wird eine separate Wiederherstellungskopie je Editor angelegt; Browser ohne Web Locks behalten diese Kopien als Rückfall, bieten aber keine atomare Sperre. Bewusstes Ersetzen sichert die vorherige Fassung ebenfalls. Dies gilt für Notizentwürfe; das KI-Eingabefeld wird separat pro Benutzer und Patient gesichert.

Manuelles Tippen beendet die Spracherkennung und ignoriert deren verspätete Ergebnisse. Schließen des Notizfensters beendet eine laufende Aufnahme und wartet auf das Ende, maximal fünf Sekunden. Überlange Notizen bleiben vollständig erhalten; oberhalb von 10.000 Zeichen ist Speichern gesperrt. Workflow-Texte sind in Deutsch und Englisch übersetzt und nutzen die bestehende Sprachumschaltung. Andere Sprachen verwenden für diese neuen Texte vorerst Englisch.

Die Deployment-Prüfung führt jetzt die gesamte Workflow-Browsersuite auf Desktop und Mobil aus. PUBLIC_BASE_URL aktiviert zusätzlich den Versionsvergleich und die Notizfenster-Tests über den öffentlichen HTTPS-Zugang. Ohne diese Variable wird ausdrücklich gemeldet, dass keine öffentliche Prüfung erfolgt ist. Die erweiterte Suite prüft zusätzlich die KI-Eingabewiederherstellung und die Zeichengrenze, ohne Patientennotizen zu schreiben oder KI aufzurufen. Backend-Änderungen separat erst nach Backup und erfolgreichen Backend-Tests bauen und starten; danach das Frontend bereitstellen.

## Weitere Bedien- und Speicherverbesserungen

Während einer ausstehenden Tab-Sperre zeigt der Editor „Entwurf wird lokal gesichert“ statt eines vorzeitigen Erfolgs. Die Sperranfrage endet nach fünf Sekunden; die Wiederherstellungskopie bleibt erhalten. Überholte wartende Fassungen werden vor dem Hauptschreibzugriff übersprungen. Bei einem Speicherfehler steht ein erneuter lokaler Versuch bereit. „Notiztext kopieren“ schreibt nur nach Klick in die Zwischenablage; bei verweigerter Berechtigung wird der Text zum manuellen Kopieren markiert.

Entwurfsmetadaten werden geprüft, ungültige Datums- und Speicher-ID-Felder ignoriert. Eine beschädigte Fassung blockiert die übrigen Einträge nicht und wird nicht automatisch gelöscht. Die Verwaltung sortiert neueste Fassungen zuerst, bietet Textsuche, Aktualisieren und lokale Datums-/Ablaufanzeigen. Das Übernehmen verlangt Bestätigung und erhält bei gültiger ID den ursprünglichen Idempotenzschlüssel. Erfolg wird erst nach erfolgreicher lokaler Sicherung angezeigt. Die Speicherleiste bleibt auf kleinen Bildschirmen beim Scrollen erreichbar; Zeichenzähler und Speicherstatus sind dem Eingabefeld für assistive Technik zugeordnet.


## PoC-Erweiterungen: Aufträge, Suche und Notizen

Die Patientenarbeitsfläche wird beim Wechsel von Benutzer, Praxis oder Patient vollständig neu aufgebaut. Verspätete KI-Antworten verändern die neue Arbeitsfläche nicht. KI-Eingaben bleiben während einer Anfrage bearbeitbar; nach Erfolg wird nur die seit dem Start unveränderte Eingabe geleert. Änderungen in einem anderen Tab werden vor dem Leeren ebenfalls berücksichtigt.

Vor dem KI-Aufruf werden Inhalt, ausgewählte Prompt-Version, Modell und Auftragsschlüssel patienten- und benutzerspezifisch für höchstens 30 Tage lokal gesichert. Nach Neuladen erscheinen „Auftragsstatus prüfen“ und „Auftrag wiederaufnehmen“. Statuslesen erzeugt kein neues Dokument; Wiederaufnahme verwendet den ursprünglichen Inhalt und Schlüssel. Gleiche Eingaben verwenden auch bei erneutem Klick denselben noch offenen Auftrag. Eine nicht verfügbare lokale Sicherung verhindert den Start mit sichtbarer Fehlermeldung. Ein unbekannter Status nach Verbindungsabbruch ist kein Nachweis, dass der Server nichts gespeichert hat.

Fehler beim Laden von Kommunikation, Modellen und Vorlagen erscheinen mit Wiederholungsaktion. Bei fehlerhaft geladenen KI-Vorlagen/Modellen bleibt der normale Generierungsknopf gesperrt. Dokumente lassen sich nach Text und Status filtern; freigegebene Dokumente werden über „Weitere Dokumente laden“ vollständig zugänglich. Die Suche arbeitet für diesen PoC auf der bereits geladenen Patientenliste, nicht auf einer serverseitigen Volltextsuche.

Die ausfüllbare Notizvorlage hängt Befund, Maßnahme und Verlauf an vorhandenen Text an. Erst das Übernehmen sichert diese Vorlagenfelder im Notizentwurf. Im Dokumentbereich lassen sich mehrere gespeicherte Notizen auswählen, chronologisch als Vorschau prüfen und gesammelt in die KI-Eingabe übernehmen. Vorhandene Eingaben werden nur nach Bestätigung ersetzt; die Übernahme löst keinen KI-Aufruf aus.

## Selbst gehostetes Whisper

Der optionale Compose-Dienst `whisper` verwendet faster-whisper auf der CPU (INT8), standardmäßig das mehrsprachige Modell `base`. Der Modelldownload erfolgt beim ersten Start in das Volume `jthealth_whisper_models`. Dabei werden keine Audioaufnahmen übertragen. Der Dienst veröffentlicht keinen Host-Port; das Backend prüft Sitzung, Notizrecht und Patientenzugehörigkeit vor jedem Upload.

```bash
docker compose --profile whisper build whisper backend frontend
docker compose --profile whisper up -d whisper
# Erst fortfahren, wenn der Whisper-Healthcheck gesund ist.
docker compose up -d --no-deps backend
PUBLIC_BASE_URL=https://jt-health.diskraptor.com bash scripts/deploy-frontend.sh
```

Die zusammengeführte Fassung enthält sowohl die serverseitige Dokumententwurfsfunktion mit Versionskonflikten als auch die zehn PoC-Erweiterungen. `WHISPER_MODEL` und `WHISPER_THREADS` sind optional; `WHISPER_URL` überschreibt die interne Adresse. Der Modellstart kann mehrere Minuten dauern.

Die kanonische Migrationsfolge ist V22 Prompt-Mandantentrennung, V23 Java-Testfallkopien, V24 Demo-Promptkatalog, V25 KI-Aufträge, V26 Notiz-Idempotenz und V27 Dokumententwurfsstand. V26 und V27 enthalten unverändert die SQL-Inhalte, die auf der älteren Serverlinie bereits als V23 und V22 liefen.

Für genau diese ältere Serverlinie gibt es `scripts/reconcile-legacy-migrations.sql`. Nach geprüfter Datenbanksicherung und Stoppen der Backend-Schreibzugriffe prüft das Skript Beschreibungen, Dateinamen, Erfolg, Schema und die beiden bekannten Flyway-Prüfsummen. Es protokolliert die ursprünglichen Historienzeilen in `migration_lineage_audit` und ändert ausschließlich die Versionsnummern/Dateinamen von V22→V27 sowie V23→V26. SQL-Inhalte und Prüfsummen bleiben gleich. Bei einem unbekannten Stand bricht es vollständig ab. Ein zweiter Lauf ist wirkungslos. Es darf kein pauschales `flyway repair` verwendet werden.

Danach einmal mit `FLYWAY_OUT_OF_ORDER=true docker compose up -d --no-deps backend` starten, damit die noch fehlenden kanonischen V22–V25 ausgeführt werden. Nach erfolgreicher Prüfung erneut ohne diese Umgebungsvariable starten; der Normalbetrieb verwendet `out-of-order=false`. Vor der Liveübernahme wurde der vollständige Übergang an einer PostgreSQL-Kopie der Serverdatenbank geprüft. Hashvergleiche aller Patienten, Notizen und Dokumentdaten (ausgenommen die absichtlich neu zugeordneten Prompt-IDs) bestätigen den Erhalt der vorhandenen Inhalte.


Im Notizfenster steht „Whisper-Diktat auf dem Praxisserver“. Audioaufnahme und Browser-Spracherkennung sind getrennte Funktionen. Die Aufnahme bleibt bis zum Klick auf „Transkribieren“ im Arbeitsspeicher des Browsers und kann dort angehört oder verworfen werden. Whisper verarbeitet maximal zwei Minuten und 10 MB pro Aufnahme, jeweils einen Auftrag gleichzeitig. Die API wartet höchstens 110 Sekunden auf den Dienst; ein Uploadfehler erhält die Aufnahme zur Wiederholung. Das Transkript muss vor dem Anhängen ausdrücklich übernommen werden. Mikrofonspuren und Objekt-URLs werden beim Beenden freigegeben. Die Aufnahme wird weder auf dem Server noch im Browser dauerhaft gespeichert und geht beim Neuladen verloren. Vorgeschaltete Reverse-Proxys müssen ebenfalls mindestens 10 MB Upload und 125 Sekunden Antwortwartezeit erlauben.

Die Implementierung folgt der [faster-whisper-Dokumentation](https://github.com/SYSTRAN/faster-whisper).

## Prüfungen und Rollback

`frontend/e2e/poc-workflow.spec.ts` führt den gesamten Notiz–KI–Bearbeiten–Freigabe–Wiederöffnen-Ablauf mit einer zustandsbehafteten synthetischen API aus. Weitere Fälle prüfen Patientenwechsel, Eingaben während einer Anfrage, Wiederaufnahme nach Neuladen, Ladefehler, Suche und Notizbündel. Dies prüft die echte Browseroberfläche ohne Patientenschreibzugriffe oder kostenpflichtige KI-Aufrufe; echte Backendberechtigungen und Persistenz werden separat durch die Spring-Tests geprüft. Die Suite läuft auf Desktop und Mobil und wird in `verify-frontend.sh` zusätzlich ausgeführt.

`python3 scripts/test-deploy-frontend.py` prüft unter Linux Erfolg sowie Build-, Start- und Verifikationsfehler mit simulierten Dockerbefehlen. `deploy-frontend.sh` serialisiert Deployments über `flock`, hält ein vorheriges Image als Rollbacktag fest und bestätigt die Rückkehr anhand der alten Versionsdatei. Es setzt Linux mit `flock`, Docker Compose, curl, Node und installierten Frontend-Testabhängigkeiten voraus. Das Rollback betrifft ausschließlich das Frontend und führt keine Datenbankmigrationen zurück.
