# Fachliches Review in 30 Minuten

[Dokumentation](README.md) · [Benutzerhandbuch](benutzerhandbuch.md) · [Offene Freigaben](GO-LIVE.md)

Ziel ist konkretes Feedback zu Praxisabläufen, Verständlichkeit und fehlenden Funktionen. Das Review ist keine
klinische Freigabe und kein unabhängiger Sicherheitstest. Ausschließlich synthetische Daten verwenden.

## Vorbereitung

1. Zielumgebung, Commit bzw. sichtbare Version und aktivierte Funktionen notieren.
2. Demo nach [README](../README.md#demo-lokal-starten) starten. Kein Datenreset als Routinevorbereitung;
   vorhandene Review-Ergebnisse erhalten.
3. Für einen reproduzierbaren Ablauf `AI_PROVIDER=mock` verwenden. Einen echten Modelltest ausdrücklich
   separat planen und kennzeichnen.
4. Zugänge für Therapeut, Mitarbeiter und Administrator bereithalten. Synthetische Demozugänge stehen in
   [helpers.ts](../frontend/e2e/helpers.ts); persönliche Zugänge sicher bereitstellen.
5. Einen geeigneten synthetischen Patienten wählen. Für Whisper vorab Dienstzustand und Mikrofon prüfen.

## Ablauf

| Zeit  | Rolle und Station                   | Prüfen                                                             | Feedbackfrage                                                    |
| ----- | ----------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------- |
| 3 Min | Therapeut: Anmeldung und Dashboard  | Orientierung, Termine, offene Arbeit                               | Findest du den nächsten Arbeitsschritt?                          |
| 4 Min | Therapeut: Patientenarbeitsfläche   | Suche, Stammdaten, Notizen, Verlauf                                | Fehlt für die Behandlung eine Information?                       |
| 6 Min | Therapeut: Notiz und KI-Entwurf     | Notiz speichern, übernehmen, Entwurf erzeugen, Quellen vergleichen | Ist die Trennung zwischen Eingabe und KI-Vorschlag verständlich? |
| 4 Min | Therapeut: Bearbeitung und Freigabe | Korrektur, gespeicherter Bearbeitungsstand, Freigabe/Ablehnung     | Welche fachlichen Fehler müssten auffallen?                      |
| 3 Min | Administrator: Audit                | Zugehörige Aktion, Akteur, Modell-/Promptbezug                     | Ist der Vorgang nachvollziehbar?                                 |
| 3 Min | Mitarbeiter: Rechte                 | Lesen und Termin anlegen; keine Notiz-/KI-Erzeugung im Standard    | Passt die Aufgabenverteilung?                                    |
| 3 Min | Administrator: Einstellungen        | Rechte, KI-Freigabe, Modell und Integrationsstatus                 | Sind Zuständigkeiten und aktive Funktionen klar?                 |
| 4 Min | Gemeinsam                           | Beobachtungen ordnen und nächste Schritte bestimmen                | Was blockiert den nächsten sinnvollen Test?                      |

Ein Therapeut hat standardmäßig keinen organisationsweiten Audit-Zugriff. Für die Auditstation bewusst zum
Administrator wechseln. Individuelle Rechte können vom Standard abweichen und gehören ins Protokoll.

## Optionale Vertiefungen

- **Whisper:** synthetischen Text mit Negation, Zahl und Seitenangabe diktieren; Transkript prüfen und erst
  dann übernehmen.
- **Wiederaufnahme:** offenen Auftrag nach Unterbrechung über Status prüfen; nicht ungeprüft einen neuen
  Auftrag starten.
- **Pilotentwürfe:** Server-Speicherstatus, Abmelden und Wiederanmeldung prüfen; Offline-Eingaben nicht als
  gesichert behandeln.
- **Portal:** synthetische Unterlage einreichen, persönlich freigeben und Quellenentwurf prüfen.
- **Integrationen:** Sandbox, Vorlage, Referenzanbieter und realen Adapter unterscheiden; kein Teststatus als
  echte Buchung interpretieren.

## Änderungsvorschläge erfassen

| Feld                  | Eintrag                                                            |
| --------------------- | ------------------------------------------------------------------ |
| Funktion / Bildschirm | Wo tritt das Problem auf?                                          |
| Rolle und Umgebung    | Demo oder Pilot; Standardrechte oder Override                      |
| Schritte              | Kurze reproduzierbare Abfolge                                      |
| Erwartung             | Welches Verhalten wäre für den Praxisablauf passend?               |
| Beobachtung           | Was passiert tatsächlich?                                          |
| Auswirkung            | Blockiert, erschwert oder verbessert den Ablauf                    |
| Vorschlag             | Konkrete Änderung, sofern schon bekannt                            |
| Nachweis              | Version, Zeitpunkt und synthetischer Screenshot; keine Geheimnisse |
| Nächster Schritt      | Verantwortliche Person und Priorität                               |

Fachliche Fehler, Bedienprobleme und Erweiterungswünsche getrennt erfassen. Für die technische Übergabe
zusätzlich Repository-Zugriff, vollständigen Arbeitsstand und Betrieb prüfen:
[Übergabe](QME-TECHNICAL-HANDOVER.md).
