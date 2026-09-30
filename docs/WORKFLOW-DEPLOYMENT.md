# Notiz- und Dokumentationsworkflow

„Notiz anlegen“ öffnet ein Dialogfenster. Der Text wird bei jeder Änderung im Browser auf diesem Gerät gesichert, getrennt nach Praxis, Benutzer und Patient. Schließen und erneutes Laden erhalten den Entwurf. Andere Geräte erhalten ihn nicht. „Notiz speichern“ überträgt ihn an den Server; erst nach erfolgreicher Antwort wird der lokale Entwurf entfernt. Ein Speicherfehler bleibt sichtbar, der Text bleibt erhalten. „Entwurf verwerfen“ löscht ihn nach Bestätigung.

„Speichern und Dokumentation vorbereiten“ sowie „Dokumentation daraus erstellen“ übernehmen die Notiz ins KI-Eingabefeld. Bei vorhandener Eingabe fragt die App vor dem Ersetzen nach. Die KI wird erst mit „Entwurf erstellen“ aufgerufen. Im geöffneten Dokument stehen Ausgangsnotiz und Dokumentation nebeneinander; auf kleinen Bildschirmen untereinander. Die bestehenden Freigaberechte und die serverseitige Entwurfsfunktion bleiben maßgeblich.

Der Mikrofontest misst acht Sekunden lang nur den lokalen Tonpegel. Er überträgt und speichert kein Audio. Ein erkanntes Signal bestätigt das Mikrofon, nicht den Sprachdienst. Die eigentliche Spracheingabe verwendet weiterhin die Browser-Spracherkennung. Lokales Whisper ist nicht eingebunden.

Weitere Bedienhilfen: Strg+Enter bzw. ⌘+Enter im Notizfeld speichert ohne KI-Aufruf. Offline bleiben Eingaben lokal erhalten; die Server-Speicherknöpfe werden nach Wiederverbindung wieder aktiv. Der lokale Sicherungszeitpunkt ist sichtbar. Verwerfen lässt sich im noch offenen Fenster rückgängig machen, solange noch keine neue Eingabe erfolgt ist. Änderungen desselben Entwurfs in einem anderen Tab werden als Konflikt angezeigt; erst die bewusste Auswahl einer Fassung erlaubt weiteres Speichern. Das ist ein Browser-Schutz, keine atomare geräteübergreifende Sperre.

Nach erfolgreichem Server-Speichern verhindert ein Fehler beim Entfernen des lokalen Entwurfs erneutes Senden. Schließen versucht die Bereinigung erneut; ein inzwischen neuer Entwurf aus einem anderen Tab wird erhalten. Dialoge sperren das Scrollen des Hintergrunds und Escape schließt nur den obersten Dialog. Lange Ausgangsnotizen sind per Tastatur scrollbar und einklappbar. Die Mikrofonfreigabe wartet höchstens 15 Sekunden, die Versionsprüfung höchstens 8 Sekunden; anschließend kann erneut versucht werden.

## Bereitstellung auf dem Docker-Host

```bash
PUBLIC_BASE_URL=https://jt-health.diskraptor.com bash scripts/deploy-frontend.sh
```

Der Befehl führt die Workflow-Komponententests aus, baut und startet ausschließlich das Frontend und prüft anschließend die laufende Version und das Notizfenster mit Playwright auf Desktop und Mobilansicht. Der Smoke-Test speichert keine Patientennotiz und ruft keine KI auf. Er tippt einen synthetischen lokalen Entwurf, lädt die Seite neu und verwirft den Entwurf wieder. Auch `start.sh` ruft die Prüfung nach dem Stack-Start auf. Ein Fehler beendet das Skript mit einem Fehlercode; ein automatisches Rollback erfolgt nicht.

Voraussetzungen auf dem Host: Node.js, installierte Frontend-Abhängigkeiten (`npm ci` in `frontend`), Playwright Chromium und Docker Compose. `E2E_THERAPEUT_USER` und `E2E_THERAPEUT_PASSWORD` setzen das Testkonto; ohne sie gelten die vorhandenen Demo-Fallbacks aus `frontend/e2e/helpers.ts`. Auf einem System ohne Demo-Konten müssen diese Variablen gesetzt sein. Das Konto benötigt Patientenzugriff und Notizrechte; mindestens ein zugänglicher Patient ist erforderlich. Keine Zugangsdaten in Skripte oder Versionsdateien schreiben.

`bash scripts/verify-frontend.sh` prüft eine bereits laufende Bereitstellung. Oben in der App wird die Version angezeigt; „Version prüfen“ vergleicht die geöffnete Ansicht mit `/version.json`, ohne ungespeicherte Eingaben durch Neuladen zu verlieren. Die Build-Kennung wird aus Frontendquellen, Lockdatei und Vite-Konfiguration berechnet und erfasst auch noch nicht committete Änderungen. Unterschiedliche Quellstände erzeugen unterschiedliche Kennungen.

## Erweiterte Zuverlässigkeit

Notizen senden eine im lokalen Entwurf gespeicherte UUID als Idempotency-Key. Das Backend benötigt Migration V23 und die neue NoteService-Version; wiederholte und gleichzeitige Anfragen desselben Benutzers für denselben Patienten und Schlüssel liefern dieselbe Notiz. Andere Inhalte mit demselben Schlüssel werden mit 409 abgewiesen. Automatische HTTP-Retries erfolgen nur bei Lesezugriffen und Anfragen mit Idempotenzschlüssel. Allgemeine API-Aufrufe enden nach 20 Sekunden, KI-Generierung nach 120 Sekunden, Session-Refresh nach 10 Sekunden. Ein Timeout bedeutet bei Schreibzugriffen nicht sicher, dass nichts gespeichert wurde.

Neue lokale Notiz- und KI-Eingabeentwürfe erhalten 30 Tage Aufbewahrung seit der letzten Änderung; abgelaufene Daten werden beim nächsten Zugriff entfernt. Altdaten ohne Ablaufdatum werden nicht automatisch gelöscht. Unter „Lokale Entwürfe verwalten“ lassen sich Konfliktfassungen einsehen, übernehmen oder gezielt löschen. Notiz-Schreibvorgänge werden mit Web Locks serialisiert. Vor jedem Schreibvorgang wird eine separate Wiederherstellungskopie je Editor angelegt; Browser ohne Web Locks behalten diese Kopien als Rückfall, bieten aber keine atomare Sperre. Bewusstes Ersetzen sichert die vorherige Fassung ebenfalls. Dies gilt für Notizentwürfe; das KI-Eingabefeld wird separat pro Benutzer und Patient gesichert.

Manuelles Tippen beendet die Spracherkennung und ignoriert deren verspätete Ergebnisse. Schließen des Notizfensters beendet eine laufende Aufnahme und wartet auf das Ende, maximal fünf Sekunden. Überlange Notizen bleiben vollständig erhalten; oberhalb von 10.000 Zeichen ist Speichern gesperrt. Workflow-Texte sind in Deutsch und Englisch übersetzt und nutzen die bestehende Sprachumschaltung. Andere Sprachen verwenden für diese neuen Texte vorerst Englisch.

Die Deployment-Prüfung führt jetzt die gesamte Workflow-Browsersuite auf Desktop und Mobil aus. PUBLIC_BASE_URL aktiviert zusätzlich den Versionsvergleich und die Notizfenster-Tests über den öffentlichen HTTPS-Zugang. Ohne diese Variable wird ausdrücklich gemeldet, dass keine öffentliche Prüfung erfolgt ist. Die erweiterte Suite prüft zusätzlich die KI-Eingabewiederherstellung und die Zeichengrenze, ohne Patientennotizen zu schreiben oder KI aufzurufen. Backend-Änderungen separat erst nach Backup und erfolgreichen Backend-Tests bauen und starten; danach das Frontend bereitstellen.

## Weitere Bedien- und Speicherverbesserungen

Während einer ausstehenden Tab-Sperre zeigt der Editor „Entwurf wird lokal gesichert“ statt eines vorzeitigen Erfolgs. Die Sperranfrage endet nach fünf Sekunden; die Wiederherstellungskopie bleibt erhalten. Überholte wartende Fassungen werden vor dem Hauptschreibzugriff übersprungen. Bei einem Speicherfehler steht ein erneuter lokaler Versuch bereit. „Notiztext kopieren“ schreibt nur nach Klick in die Zwischenablage; bei verweigerter Berechtigung wird der Text zum manuellen Kopieren markiert.

Entwurfsmetadaten werden geprüft, ungültige Datums- und Speicher-ID-Felder ignoriert. Eine beschädigte Fassung blockiert die übrigen Einträge nicht und wird nicht automatisch gelöscht. Die Verwaltung sortiert neueste Fassungen zuerst, bietet Textsuche, Aktualisieren und lokale Datums-/Ablaufanzeigen. Das Übernehmen verlangt Bestätigung und erhält bei gültiger ID den ursprünglichen Idempotenzschlüssel. Erfolg wird erst nach erfolgreicher lokaler Sicherung angezeigt. Die Speicherleiste bleibt auf kleinen Bildschirmen beim Scrollen erreichbar; Zeichenzähler und Speicherstatus sind dem Eingabefeld für assistive Technik zugeordnet.
