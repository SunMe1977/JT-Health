# Verbundener Referenzanbieter und Dokumentprüfung

[Dokumentation](README.md) · [Integration Studio](INTEGRATIONS.md) · [Pilot](PILOT.md)

Stand: 2. Oktober 2026. Auf Wunsch wird **ein Anbieter simuliert**. Keine Verbindung zu einem Bank-, Telefon-,
Kalender- oder Transportunternehmen. Nur synthetische Daten verwenden. Fachliche Produktabnahme und Freigabe
für reale Versorgung sind weiterhin offen.

## Bedienung

1. Einstellungen → Integration Studio → „Simulation über OAuth verbinden“.
2. Auf der separaten Zustimmungsseite autorisieren. Der Zugang gilt eine Stunde und bleibt ausschließlich
   verschlüsselt im Backend; der Browser erhält keinen Anbieter-Bearer-Token.
3. Kalender, Telefonie, Zahlungen oder Transport auswählen und synthetischen Vorgang anlegen. Folgeaktionen
   berücksichtigen Version, Idempotenz und Zustand. Transport verlangt `consent: true`.
4. Webhook abonnieren, Zustellung mit zwei Fehlern testen, Status aktualisieren. Erwartet:
   `DELIVERED_REFERENCE`, drei Versuche. Ein Telefonievorgang löst einen signierten Callback aus.
5. „Synthetische SMART/FHIR-Daten abrufen“ zeigt einen synthetischen Patienten und DocumentReference.

Der Autorisierungsablauf verwendet S256-PKCE, kurzlebigen Zustand mit Bindung an Organisation und Mitarbeiter,
einmalige Codes, Zustimmungscookie und verschlüsselte Token. Das interne `/oauth/prepare` und die vertrauliche
Service-Authentifizierung sind ein proprietäres Simulationsprofil: **keine vollständige SMART-Konformität**,
kein reales Patientenkonto, keine Anbieterzertifizierung. Externe SMART-Server benötigen einen gesondert
konfigurierten und getesteten Adapter. Referenz:
[SMART App Launch 2.2](https://hl7.org/fhir/smart-app-launch/STU2.2/app-launch.html).

## PDF/OCR

Im Patientenportal PDF auswählen, erkannten Text gegen das Original prüfen, korrigieren und ausdrücklich
bestätigen. Maximal 8 MiB, 20 Seiten und 50.000 Zeichen im gespeicherten Text. Vorschauen verfallen nach einer
Stunde. Original-PDF, SHA-256 und Seitenmetadaten bleiben beim Bericht und werden mit ihm gelöscht. Originale
lassen sich ausschließlich mit passender Patientensitzung herunterladen.

PDFium liest Text, Tesseract (`deu+eng`) erkennt bildbasierte Seiten. PDFium wird ohne aktivierte
JavaScript-Ausführung verwendet. Der Dienst hat kein externes Netzwerk, läuft ohne Root und ohne
Schreibzugriff auf sein Dateisystem, mit begrenztem temporärem Speicher, Arbeitsspeicher, CPU, Prozesszahl und
Verarbeitungszeit. Ein Subprozess pro Dokument; keine Dokumentinhalte in Logs. Unlesbare/verschlüsselte PDFs
werden abgewiesen. OCR ist fehleranfällig; die Bestätigung ist keine medizinische Beurteilung. Bibliothek:
[pypdfium2](https://pypi.org/project/pypdfium2/).

## Zusammenfassungen und Einwilligung

In „Vom Patienten freigegebene Unterlagen“ kann eine persönlich berechtigte behandelnde Person einen lokalen
Testentwurf oder einen KI-Entwurf erzeugen. Die lokale Simulation ist ein gekennzeichneter Quellenauszug,
keine echte KI-Zusammenfassung.

Der echte KI-Pfad verwendet den konfigurierten bestehenden AI-Client. Er verlangt die Praxisfreigabe sowie
eine ausdrückliche, widerrufbare Patientenfreigabe für diesen Anbieter. Bekannte Identifikatoren werden
pseudonymisiert; dies garantiert keine Anonymität. Jeder Abschnitt benötigt ein exakt im übermittelten
Quelltext vorhandenes Zitat. Das prüft die Existenz des Zitats, nicht die medizinische Richtigkeit seiner
Interpretation. Unvollständige, auffällige oder unbelegte Antworten werden verworfen. Keine automatische
Freigabe und keine automatische Übernahme in die Praxisakte.

Entwürfe sind `DRAFT_REQUIRES_REVIEW`; Freigabe erfordert `DOCUMENT_APPROVE`, aktuelle persönliche
Patientenfreigabe, Versionsprüfung und bestätigten Quellenabgleich. Originalentwurf, Quellenhash, Bearbeitung,
Prüfer und Prüfzeit bleiben gespeichert. Widerruf verhindert weitere Abrufe und neue KI-Verarbeitung; bereits
übertragene Daten können nicht zurückgerufen werden. Vier Generierungen pro Patient/Stunde, maximal 20 pro
Bericht. Eine unterbrochene Generierung wird nach 15 Minuten als fehlgeschlagen markiert und nicht automatisch
kostenpflichtig wiederholt.

## Betrieb

`compose.integrations.yaml` wird mit **genau einer** Basis (`compose.yaml` für Demo oder `compose.pilot.yaml`
für isolierten Pilot) kombiniert. Für den regulären Pilot-Releaseweg sind diese zusätzlichen Dienste nicht
automatisch im Manifest enthalten; ihre Einbindung muss gesondert geprüft und freigegeben werden. Zwei
unabhängige zufällige Schlüssel mit mindestens 32 Zeichen benötigt: `REFERENCE_PROVIDER_KEY`,
`DOCUMENT_WORKER_KEY`; nur in geschützter Umgebungskonfiguration speichern. `PUBLIC_BASE_URL` muss auf die
tatsächliche HTTPS-Adresse zeigen. Keine neuen Host-Ports. Referenzdaten liegen im eigenen Volume,
Originaldokumente in PostgreSQL.

Beispiel für eine bereits konfigurierte Demo:

```sh
docker compose -f compose.yaml -f compose.integrations.yaml up -d --build --wait
```

Schlüsselrotation invalidiert verschlüsselte Referenzverbindungen; anschließend neu verbinden. Vor
Datenbankmigration ein geprüftes Backup erstellen. Für Rollback alte Images und Konfiguration sichern; ältere
Software nicht gegen eine neuere Flyway-Migration starten, ohne den Rollback vorher zu prüfen. Ein
vollständiger Datenbank-Restore würde neue Daten verlieren und darf nicht automatisch erfolgen.

## Abnahme vor realer Versorgung

Technische Prüffälle im Repository: OAuth-Code-Replay/PKCE, Mandantentrennung, Zustands-/Versionskonflikte,
HMAC-Manipulation und Wiederholung, echte Text-PDF/OCR-Verarbeitung, PDF-Zugriff/Löschkaskade,
Freigabe-/Einwilligungsgrenzen und fachlicher Entwurfsworkflow; HTTPS-Browsertest verbindet diese Bausteine.

Noch durch benannte Verantwortliche abzunehmen:

- Fachlich: repräsentative, zulässig bereitgestellte Befunde mit Negationen, Widersprüchen, Dosierungen,
  Einheiten, Datumsbezug und schwierigen Scans; Fehlerkriterien und dokumentierte Entscheidung der
  medizinischen Leitung.
- Sicherheit/Betrieb: unabhängiger Zugriffstest, Wiederherstellung auf separatem System, Alarmierung,
  Schlüsselrotation, Löschfristen, Support und Verantwortliche. Automatische Tests sind kein unabhängiger
  Penetrationstest.
- Reale Anbieter: Verträge, Datenschutzinformationen, zulässige Verarbeitung, Test-/Produktivkonten,
  Anbieter-Abnahmetests und reale Zustell-/Buchungsnachweise. Der Referenzanbieter erfüllt diese Punkte nicht.

Abnahmeprotokoll je Fall: verantwortliche Person, Datum, Version/Commit, Eingangsdatenreferenz, Erwartung,
tatsächliches Ergebnis, Fehler, Entscheidung und Unterschrift. Keine dieser Freigaben wird automatisch als
erfolgt markiert.
