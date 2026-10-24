# Benutzerhandbuch

[Dokumentation](README.md) · [Fachliches Review](REVIEW.md) · [Technischer Betrieb](OPERATIONS.md)

Diese Anleitung beschreibt den JT-Health-Prototyp für Therapeuten, Mitarbeiter und Administratoren. Bis zur
gesonderten Pilotfreigabe ausschließlich synthetische Patientendaten verwenden. Sichtbare Funktionen hängen
von Rolle, individuellen Rechten und aktivierten Diensten ab.

## Anmeldung und Arbeitsende

Die Adresse der jeweiligen Demo- oder Pilotumgebung öffnen und mit dem persönlichen Zugang anmelden. Im Pilot
ist für Administratoren zusätzlich ein eingerichteter MFA-Code erforderlich. Bei zu vielen Anmeldeversuchen
die angezeigte Wartezeit beachten; es gibt keine allgemeine Regel „nach drei Fehlern gesperrt“.

Nach Arbeitsende über **Abmelden** ausloggen. Im Pilot wird die Oberfläche nach Inaktivität gesperrt. Vor dem
Schließen prüfen, ob Eingaben erfolgreich gespeichert wurden; ein ausstehender oder fehlgeschlagener
Speichervorgang ist noch keine Sicherung.

## Rollen im Überblick

| Standardrolle | Typische Aufgaben                                                                               | Standardmäßig nicht enthalten                                                |
| ------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Therapeut     | Patienten pflegen, Notizen und KI-Entwürfe erstellen, eigene Entwürfe prüfen, Termine verwalten | Benutzerverwaltung und organisationsweiter Audit                             |
| Mitarbeiter   | Patienten, Notizen und Dokumente lesen; Termine lesen/anlegen; eigene Aktivitäten               | Patienten anlegen/ändern, Notizen anlegen, KI-Generierung und Administration |
| Administrator | Fachliche und organisatorische Verwaltung, Benutzer, Rechte, Modelle und Audit                  | Eigene Aktivitätsansicht; dafür organisationsweiter Audit                    |

Individuelle Freigaben oder Sperren können davon abweichen. Eine ausgeblendete Aktion nicht über andere URLs
umgehen. Bei fehlenden Rechten den Administrator ansprechen. Details:
[Berechtigungen](SECURITY-PERMISSIONS.md).

## Von der Notiz zur Dokumentation

1. **Patienten** öffnen, synthetischen Patienten suchen und dessen Arbeitsfläche öffnen.
2. **Notiz anlegen** wählen. Befund, Maßnahmen und Verlauf eingeben; bei Bedarf die Notizvorlage nutzen.
3. **Notiz speichern** überträgt die Notiz an den Server. Erst die bestätigte Speicherung schließt den Vorgang
   ab.
4. **Speichern und Dokumentation vorbereiten** oder **Dokumentation daraus erstellen** übernimmt Text in das
   KI-Eingabefeld. Vorhandener Text wird erst nach Bestätigung ersetzt.
5. Eingabe prüfen und **Entwurf erstellen** wählen. Das Übernehmen einer Notiz allein löst keinen KI-Aufruf
   aus.
6. Originalnotiz und KI-Entwurf vergleichen. Besonders Negationen, Seitenangaben, Zahlen, Zeitbezüge und
   unbelegte Ergänzungen kontrollieren.
7. Bearbeitungsstand speichern und bewusst **Freigeben** oder **Ablehnen** wählen. KI-Erzeugung allein gibt
   kein Dokument frei.

Mehrere gespeicherte Notizen lassen sich auswählen, chronologisch in einer Vorschau prüfen und gemeinsam
übernehmen. Ein Mock-Ergebnis ist ein Testentwurf. Freigegebene Dokumente sind abgeschlossen; Änderungen nicht
durch Überschreiben eines alten Entwurfs erzwingen.

## Entwürfe und Unterbrechungen

| Situation               | Was zu beachten ist                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------------- |
| Demo                    | Private Eingaben werden auf diesem Browser gespeichert; nicht automatisch auf anderen Geräten                 |
| Pilot                   | Private Eingaben werden benutzergebunden auf dem Server gesichert und verfallen nach 24 Stunden ohne Änderung |
| Offline im Pilot        | Fenster offen halten; ohne erfolgreiche Serverantwort besteht keine dauerhafte Sicherung                      |
| Konflikt / Meldung 409  | Aktuellen Stand laden, Fassungen vergleichen und bewusst auswählen                                            |
| KI-Aufruf unterbrochen  | Zuerst **Auftragsstatus prüfen**, gegebenenfalls den vorhandenen Auftrag wiederaufnehmen                      |
| Unklarer Speicherstatus | Nicht davon ausgehen, dass nichts gespeichert wurde; Status und Liste prüfen                                  |

Browseraktualisierung und Gerätewechsel sind im Demo- und Pilotmodus unterschiedlich. Technische Details und
Grenzen stehen im [Workflow](WORKFLOW-DEPLOYMENT.md).

## Spracheingabe

- **Mikrofontest:** prüft nur den lokalen Tonpegel. Er bestätigt nicht, dass ein Sprachdienst funktioniert.
- **Browser-Spracherkennung:** hängt vom Browser und dessen Dienst ab. Ihre Datenverarbeitung ist getrennt zu
  betrachten.
- **Whisper-Diktat auf dem Praxisserver:** aufnehmen, gegebenenfalls anhören, bewusst **Transkribieren**
  wählen, Ergebnis prüfen und ausdrücklich übernehmen.

Whisper muss auf dem Server aktiviert sein. Maximal zwei Minuten und 10 MB pro Aufnahme. Audio bleibt bis zum
Upload im Arbeitsspeicher; bei Neuladen geht es verloren. Ein fehlgeschlagener Upload kann im offenen Fenster
erneut versucht werden. Das Transkript immer fachlich prüfen.

## Kommunikation und Patientenunterlagen

Aus freigegebener Dokumentation kann ein Kommunikationsentwurf erzeugt, geprüft und freigegeben werden. Der
vorhandene Kommunikationsversand ist als Mock implementiert; ein Status „gesendet“ beweist hier keine externe
E-Mail-Zustellung.

Das Patientenportal verwendet separate Einladungen und persönliche Freigaben. Hochgeladene Unterlagen,
OCR-Texte und Quellenentwürfe sind nicht automatisch freigegebene Praxisdokumente. Bedienung und Grenzen:
[Patientenportal](INTEGRATIONS.md#patientenportal) und [Dokumentprüfung](REFERENCE-PROVIDER.md).

## Administration

- **Benutzer und Rechte:** persönliche Konten anlegen, aktivieren/deaktivieren, Rollen und individuelle Rechte
  verwalten. Passwort-Reset sicher übergeben. Pilot-MFA wird gesondert provisioniert.
- **KI-Verarbeitung:** Praxisfreigabe dokumentieren. Der Schalter ersetzt keine Prüfung von Anbieter, Vertrag
  und Datenfluss.
- **Modelle:** ein angebotenes Kilo-Modell auswählen und speichern. API-Zugang und Anbieterwahl sind
  serverseitige Einstellungen.
- **Evaluation:** Ergebnisse und fehlende Strukturmarker prüfen. Marker nur bei fachlich begründeter Änderung
  anpassen, nicht bloß zum Erzeugen grüner Ergebnisse.
- **Audit:** organisationsweite Aktionen filtern und bei Bedarf exportieren. Audit enthält relevante
  Ereignisse, ist aber keine Zusage, dass jeder denkbare Lesezugriff erfasst wird.
- **Integration Studio:** Simulation, Anbietervorlage und tatsächlich eingerichteten Adapter unterscheiden.

## Fehlerhilfe

| Meldung / Problem       | Vorgehen                                                                      |
| ----------------------- | ----------------------------------------------------------------------------- |
| Ungültige Anmeldedaten  | Benutzername und Eingabe prüfen; bei Bedarf sicheren Passwort-Reset anfordern |
| MFA-Code abgewiesen     | Uhrzeit und provisioniertes Konto prüfen; bei Verlust Betreiberprozess nutzen |
| Sitzung abgelaufen      | Erneut anmelden; zuvor Speicherstatus beachten                                |
| Zugriff nicht erlaubt   | Effektive Rechte oder Praxis-/Patientenfreigabe prüfen lassen                 |
| Zu viele Anfragen       | Angezeigte Wartezeit abwarten                                                 |
| Whisper nicht verfügbar | Serverdienst prüfen lassen; alternativ Text eingeben                          |
| KI-Fehler               | Modell, Zugang und Einwilligung durch Administrator prüfen lassen             |

Für einen Fehlerbericht Funktion, Zeitpunkt, Schritte, erwartetes und tatsächliches Ergebnis sowie sichtbare
Version notieren. Keine Patiententexte, Passwörter oder API-Schlüssel beifügen.
