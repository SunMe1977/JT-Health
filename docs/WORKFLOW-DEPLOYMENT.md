# Notiz und Dokumentationsworkflow

[Dokumentation](README.md) · [Benutzerhandbuch](benutzerhandbuch.md) · [Betrieb](OPERATIONS.md) ·
[Migrationen](MIGRATIONS.md)

Diese Seite beschreibt Speicherverhalten, Wiederaufnahme, Spracheingabe und die gezielte
Frontend-Bereitstellung. **Demo und Pilot speichern private Eingaben unterschiedlich.** Gespeicherte
Patientennotizen und freigegebene Dokumente sind davon getrennte Fachdaten.

## Notizen erfassen und übernehmen

„Notiz anlegen“ öffnet einen Dialog. „Notiz speichern“ überträgt die Eingabe an den Server; erst die
erfolgreiche Antwort bestätigt den Fachdatensatz. Strg+Enter bzw. ⌘+Enter speichert ohne KI-Aufruf. Fehler
bleiben sichtbar. Oberhalb von 10.000 Zeichen ist die Notizspeicherung gesperrt; der Eingabetext bleibt
erhalten.

„Speichern und Dokumentation vorbereiten“ sowie „Dokumentation daraus erstellen“ übernehmen den Text in die
KI-Eingabe. Vorhandene Eingaben werden nur nach Bestätigung ersetzt. Mehrere gespeicherte Notizen lassen sich
auswählen, chronologisch prüfen und gemeinsam übernehmen. Die ausfüllbare Vorlage ergänzt Befund, Maßnahme und
Verlauf; erst ihre Übernahme schreibt diese Felder in den Entwurf.

Ein KI-Aufruf erfolgt erst mit „Entwurf erstellen“. Ausgangsnotiz und Dokumentation stehen nebeneinander, auf
kleinen Bildschirmen untereinander. Fachliche Bearbeitung und Freigabe bleiben ausdrücklich menschliche
Schritte.

## Private Eingaben in Demo und Pilot

| Eigenschaft   | Demo                                                                                       | Pilot                                                                         |
| ------------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| Speicherung   | Im Browser, nach Praxis/Benutzer/Patient getrennt                                          | Benutzergebunden auf dem Server                                               |
| Andere Geräte | Keine automatische Übertragung                                                             | Abruf nach passender Anmeldung und vor Ablauf                                 |
| Aufbewahrung  | Neue private Entwürfe bis 30 Tage seit Änderung; Altformate ohne Frist gesondert behandeln | 24 Stunden ohne Änderung, serverseitige Bereinigung                           |
| Offline       | Lokale Sicherung soweit Browserablage verfügbar                                            | Fenster offen halten; noch keine dauerhafte Serversicherung                   |
| Konflikte     | Tab-/Editorfassungen mit bewusster Auswahl                                                 | Serverrevisionen verhindern veraltete Änderungen                              |
| Abmelden      | Demo-Speicherverhalten beachten                                                            | Browsercache wird geleert/gesperrt; private Serverentwürfe bleiben bis Ablauf |

Die Serverantwort ist im Pilot maßgeblich. Ausstehende oder fehlgeschlagene Sicherungen werden sichtbar
angezeigt und können beim Verlassen warnen. Das Aktivieren des Piloten entfernt alte Browserentwürfe beim
Anmelden; benötigte Demoentwürfe vorher bewusst als Notizen sichern. Backups können ältere private Entwürfe
enthalten und benötigen eine eigene Aufbewahrungsregel.

## Schutz vor doppelten oder veralteten Änderungen

- Notizspeicherung verwendet einen UUID-Idempotenzschlüssel. Wiederholungen desselben Benutzers, Patienten und
  Inhalts liefern dieselbe Notiz; anderer Inhalt mit demselben Schlüssel ergibt 409.
- Nach bestätigter Serverspeicherung verhindert ein Fehler bei der lokalen Bereinigung ein erneutes Senden.
  Neuere Fassungen aus anderen Tabs werden berücksichtigt.
- Web Locks serialisieren lokale Notizschreibvorgänge. Eine Wiederherstellungskopie je Editor bleibt als
  Rückfall; ohne Web Locks gibt es keine atomare Tabsperre.
- „Lokale Entwürfe verwalten“ bietet Fassungen, Suche, Übernahme und gezieltes Löschen. Beschädigte Einträge
  blockieren nicht automatisch alle übrigen Fassungen.
- Serverseitige Dokumententwürfe, private Pilotentwürfe und Stammdaten besitzen eigene
  Versions-/Revisionsprüfungen. Ein 409 verlangt bewusste Konfliktauflösung.
- Patienten-, Praxis- oder Benutzerwechsel baut die Arbeitsfläche neu auf. Verspätete Antworten verändern
  keine inzwischen andere Patientenansicht.

Allgemeine API-Aufrufe haben einen begrenzten Timeout; für KI gelten längere Wartezeiten. Ein Timeout bei
einem Schreibzugriff beweist nicht, dass nichts gespeichert wurde. Automatische Wiederholung ist auf dafür
geeignete Lese-/Idempotenzaufrufe begrenzt.

## KI-Auftrag wiederaufnehmen

Vor einer Generierung werden Eingabe, Prompt-Version, Modell und Auftragsschlüssel im zum Modus passenden
Entwurfsweg gesichert. Bei fehlgeschlagener Sicherung bleibt ein sichtbarer Fehler. Nach Unterbrechung sind
„Auftragsstatus prüfen“ und „Auftrag wiederaufnehmen“ die vorgesehenen Aktionen.

Statuslesen erzeugt kein neues Dokument. Die Wiederaufnahme verwendet den ursprünglichen Inhalt und Schlüssel.
Während einer laufenden Generierung darf weiter getippt werden; nach Erfolg wird nur die seit Beginn
unveränderte Eingabe geleert. Die Suche in der geladenen Dokumentansicht ersetzt keine serverseitige
Volltextsuche über sämtliche Inhalte.

Ladefehler bei Vorlagen, Modellen und Kommunikation haben Wiederholungsaktionen. Ohne korrekt geladene
Generierungsgrundlagen bleibt der normale Erzeugungsknopf gesperrt. Fachliche Prüfschritte:
[Review](REVIEW.md).

## Mikrofon und Browsererkennung

Der Mikrofontest misst acht Sekunden lang den Tonpegel, ohne Audio zu übertragen oder zu speichern. Er
bestätigt ein Eingangssignal, nicht die Verfügbarkeit eines Transkriptionsdienstes.

Browser-Spracherkennung ist ein eigener, browserabhängiger Pfad. Sie kann einen externen Browserdienst nutzen
und ist nicht durch die selbst gehostete Whisper-Instanz abgesichert. Manuelles Tippen beendet die Erkennung
und ignoriert verspätete Ergebnisse. Die Mikrofonfreigabe hat eine begrenzte Wartezeit; bei Fehler erneut
versuchen oder Text eingeben.

## Whisper

Der Dienst nutzt faster-whisper auf der CPU mit INT8, standardmäßig das mehrsprachige Modell `base`. Der erste
Start lädt Modelldateien in das eigene Volume. Dabei werden keine Audioaufnahmen hochgeladen. Der Container
veröffentlicht keinen Host-Port und benötigt keinen OpenAI-API-Schlüssel.

Für eine konfigurierte Demo im Repository-Hauptverzeichnis:

```sh
docker compose --profile whisper up -d --build --wait whisper
```

Bei geänderter Backendkonfiguration den Backendcontainer anschließend gezielt neu erstellen. Der erste
Modelldownload kann mehrere Minuten dauern; Dienstlogs und Health abwarten. `WHISPER_MODEL`, `WHISPER_THREADS`
und `WHISPER_URL` sind in der Demo konfigurierbar. Der Pilot betreibt Whisper als Bestandteil seines separaten
Stacks.

### Aufnahme und Grenzen

1. „Whisper-Diktat auf dem Praxisserver“ starten und Audio aufnehmen.
2. Aufnahme im offenen Browser anhören oder verwerfen.
3. Erst „Transkribieren“ lädt Audio über die Backend-API hoch.
4. Transkript fachlich prüfen und ausdrücklich übernehmen.

Das Backend prüft Sitzung, `NOTE_CREATE`, Patientenzugehörigkeit und Dateityp. Maximal zwei Minuten und 10 MB;
im Backend wird jeweils ein Transkriptionsauftrag gleichzeitig angenommen. Die Anfrage wartet höchstens 110
Sekunden auf den Dienst. Ein Uploadfehler lässt die Aufnahme im offenen Browser zur Wiederholung verfügbar.

Aufnahmen werden im implementierten Ablauf nicht dauerhaft gespeichert und gehen beim Neuladen verloren.
Mikrofonspuren und Objekt-URLs werden beim Beenden freigegeben. Externe Reverse-Proxys müssen passend zu nginx
mindestens die vorgesehenen Uploadgrößen und Antwortzeiten zulassen; nginx konfiguriert 10 MiB und 125
Sekunden.

## Frontend bereitstellen

Für die Demo auf dem konfigurierten Linux-Dockerhost:

```sh
PUBLIC_BASE_URL=https://jt-health.diskraptor.com bash scripts/deploy-frontend.sh
```

Voraussetzungen: `flock`, Docker Compose, curl, Node, installierte Frontend-Abhängigkeiten und Playwright
Chromium. Das Testkonto wird über `E2E_THERAPEUT_USER` / `E2E_THERAPEUT_PASSWORD` bereitgestellt und benötigt
Patientenzugriff, Notizrechte sowie einen zugänglichen synthetischen Patienten. Ohne eigene Werte greifen
Demo-Fallbacks.

Das Skript führt Tests aus, baut nur das Frontend, startet es und prüft Version sowie Workflowoberfläche. Der
öffentliche Smoke-Test verwendet synthetische private Eingaben, speichert keine Patientennotiz und ruft keine
externe KI auf. Ohne `PUBLIC_BASE_URL` erfolgt keine öffentliche Prüfung.

`bash scripts/verify-frontend.sh` prüft eine laufende Bereitstellung. `/version.json` bildet Frontendquellen,
Lockdatei, Vite-Konfiguration und Pilotmodus ab; auch uncommittete Änderungen können daher die sichtbare
Version verändern.

## Prüfung und Rollback

`frontend/e2e/poc-workflow.spec.ts` prüft Notiz, KI, Bearbeitung, Freigabe und Wiederöffnung mit einer
zustandsbehafteten synthetischen API. Weitere Fälle decken Wechsel, Wiederaufnahme und Ladefehler ab. Das
prüft die Oberfläche; echte Backendberechtigungen und Persistenz werden separat geprüft.

`python3 scripts/test-deploy-frontend.py` simuliert unter Linux Erfolg und Fehler bei Build, Start und
Verifikation. Das Frontend-Deploymentskript serialisiert Läufe, hält das alte Image bereit und prüft bei
Rollback dessen Version. Ohne vorherigen Container ist kein Rollback möglich. Ein fehlgeschlagenes Deployment
behält seinen Fehlercode auch nach erfolgreichem Rollback.

Dieses Verfahren setzt weder Backend noch Datenbank zurück. Backendänderungen benötigen eigene Tests und ein
geprüftes Backup. Den isolierten Pilot ausschließlich über dessen [Releaseverfahren](PILOT.md) betreiben. Die
frühere abweichende Migrationslinie ist zentral unter [Migrationen](MIGRATIONS.md#historische-migrationslinie)
dokumentiert.
