# Integration Studio und Patientenportal

[Dokumentation](README.md) · [Anbietervorlagen](PROVIDER-PRESETS.md) ·
[Referenzanbieter](REFERENCE-PROVIDER.md) · [Google Calendar](GOOGLE-CALENDAR.md) ·
[Anbieterereignisse](PROVIDER-EVENTS.md)

Implementierungsstand vom 5. Oktober 2026 im bestehenden Backend, einschließlich lokaler Adapterergänzungen.
Vor Übergabe oder Deployment Commit und Arbeitsverzeichnis prüfen; diese Seite bestätigt keine
Live-Aktivierung. Aufruf: **Einstellungen → Integration Studio**, URL `/integrations`. Patientenportal:
`/patient-portal`, unabhängig von Mitarbeiterkonten.

## Funktionsumfang und klare Grenzen

Google Calendar kann über [OAuth verbunden werden](GOOGLE-CALENDAR.md): Kalender auswählen, kommende Termine
lesen und Änderungshinweise empfangen. Es erfolgt keine automatische Übernahme in den
JT-Health-Praxiskalender. Echte Google-Zugangsdaten und Kalenderfreigabe sind für den Live-Betrieb weiterhin
erforderlich.

[Anbieterereignisse](PROVIDER-EVENTS.md) können von Stripe, Cal.com und Svix signaturgeprüft empfangen und als
Metadaten angezeigt werden. Dafür müssen Betreiber den Webhook registrieren und den Signaturschlüssel im
Backend hinterlegen. Dieser Empfang ist separat von den unten beschriebenen Sandbox-Aktionen; er führt keine
automatische fachliche Synchronisation aus.

Der optionale [verbundene Referenzanbieter](REFERENCE-PROVIDER.md) ergänzt die ursprüngliche
In-Process-Sandbox um echte HTTP-Aufrufe, einen simulierten OAuth/PKCE-Ablauf, synthetische
SMART/FHIR-Antworten und signierte Zustellungen mit Wiederholungen. PDF/OCR läuft lokal in einem isolierten
Dienst. Quellengebundene Zusammenfassungen haben eine verpflichtende fachliche Prüfung. Die folgenden
Sandbox-Verträge bleiben kompatibel; die Aktionen dieses Referenzanbieters bleiben simuliert. Google und der
Event-Empfang sind davon getrennte Adapter.

| Bereich          | Implementiert                                                                                                                                         | Externe Voraussetzung / verbleibende Grenze                                                                  |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Verwaltung       | Modulstatus, mandantengetrennte Vorgänge, Audit und Sandbox-Reset                                                                                     | Keine behaupteten Anbieterpartnerschaften                                                                    |
| API-Zugänge      | Einmalige Geheimnisse, SHA-256-Speicherung, Zwecke, Scopes, 30 Tage Laufzeit, Widerruf                                                                | Opaque Sandbox-Tokens, kein OAuth-Authorization-Server                                                       |
| Entwicklerportal | API-Verträge, Beispiele, Fehlercodes, ausführbare Sandbox                                                                                             | Öffentliche Anbieterregistrierung separat zu entscheiden                                                     |
| Webhooks         | Transaktionale Outbox, HMAC-Prüfbeispiel; optional echte HTTP-Zustellung zum Referenzanbieter, persistente Retry-Queue, signierter Telefonie-Callback | Festes internes Simulationsziel; keine frei wählbaren externen Callback-URLs                                 |
| Kalender         | Free/busy, 10-Minuten-Hold, Überschneidungsschutz, Bestätigung, Stornierung                                                                           | Eigener Sandbox-Kalender; keine Synchronisierung mit Praxisterminen, Google, M365 oder Cal.com               |
| Telefonie        | Rückrufmarker, Einwilligungsmarker, verpflichtende Übergabe → Übernahme → Abschluss                                                                   | Kein Fonio-/Telefonnetzanschluss und keine Gesprächsaufzeichnung                                             |
| FHIR R4          | Collection-Export und bestätigter Textimport; Referenzanbieter mit Discovery, PKCE und synthetischem Patientenkontext                                 | Begrenzte SMART-Protokollsimulation, kein konformer vollständiger SMART/FHIR-Server und keine Zertifizierung |
| Patientenbereich | Einmaleinladungen, TXT/PDF/OCR, Originalspeicherung, persönliche Freigaben, widerrufbare KI-Zustimmung, Quellenentwürfe und fachlicher Prüfschritt    | Keine automatische medizinische Freigabe, kein Selbstregistrierungs-/Identitätsdienst                        |
| Zahlungen        | Synthetische Autorisierung, Einzug, Gebühranteil, Abgleich, Auszahlung, vollständige Erstattung                                                       | Kein PSP-Anschluss, keine echten Geldbewegungen, keine Karten- oder Kontodaten                               |
| Transport        | Synthetische Anfrage, Freigabe, Buchung, Änderung, Stornierung und Barrierefreiheitsmarker                                                            | Kein Dispositionspartner, keine echte Preisberechnung oder Fahrtbestellung                                   |

Diese Grenzen sind auch in der Oberfläche sichtbar. Ein Sandbox-Erfolg bestätigt keine externe Zustellung oder
Buchung. Bestehende externe Einstellungen werden nicht verändert. Der alte globale `WEBHOOK_URL`-Versand wird
absichtlich nicht mehr verwendet: Er besaß keine Mandantentrennung. Vor einer späteren produktiven Anbindung
sind tenantgebundene Abonnements, geschützte Schlüsselverwaltung, SSRF-Schutz, Anbieter-Abnahmetests und ein
Betriebsprozess erforderlich.

## API-Vertrag v1

Mitarbeiterverwaltung liegt unter `/api/v1/integrations` und erfordert `SETTINGS_MANAGE`. Client-Endpunkte
unter `/api/v1/connect` verlangen **zusätzlich und unabhängig von Mitarbeitercookies**
`Authorization: Bearer jti_…`. API-Schlüssel gewähren niemals Zugriff auf Patientenakten oder
Mitarbeiter-Endpunkte.

Scopes: `sandbox:read`, `calendar:read`, `calendar:write`, `voice:write`, `payment:write`, `transport:write`.
Maximal 50 aktive Zugänge pro Organisation, 120 Client-Anfragen pro Minute; Verteilung des Limits folgt dem
bestehenden RateLimitStore (Redis bei mehreren Instanzen).

- `GET /connect/operations`: letzte 100 Vorgänge.
- `GET /connect/calendar/availability?resource=…&from=…&to=…`: Belegung im UTC-Zeitraum, maximal 31 Tage,
  Scope `calendar:read`.
- `POST /connect/commands`: Scope `<kind>:write`, Header `Idempotency-Key` (maximal 100 Zeichen).

```json
{
  "kind": "voice",
  "action": "create",
  "data": { "reference": "TEST-001", "consent": false, "callbackRequested": true }
}
```

Folgeaktionen übergeben `operationId`, `expectedRevision` und `data: {}`. `transport/change` benötigt den
vollständigen neuen Transportdatensatz. Derselbe Idempotenzschlüssel und derselbe semantische JSON-Inhalt
liefern das ursprüngliche Ergebnis. Schlüssel gelten mandantenweit bis zum ausdrücklichen Sandbox-Reset;
unterschiedliche Inhalte führen zu 409. Laufende Zustandswechsel und Kalenderbelegungen werden durch eine
Datenbanksperre pro Organisation serialisiert. Maximal 2.000 Sandbox-Vorgänge pro Mandant; Reset löscht
Testvorgänge, Idempotenzdaten und zugehörige Sandbox-Ereignisse, keine Patientenunterlagen oder echten
Freigabeereignisse.

| kind      | create-Felder                                                                           | Folgeaktionen                                                         |
| --------- | --------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| calendar  | resource, start, end (ISO-8601 mit UTC-Offset, künftig, maximal acht Stunden)           | confirm, cancel                                                       |
| voice     | reference, consent (Boolean), callbackRequested (Boolean)                               | accept, danach complete                                               |
| payment   | reference, amountMinor (Ganzzahl), currency (EUR/USD/CHF), feeMinor (0 bis amountMinor) | capture/cancel; capture → reconcile/refund; reconcile → payout/refund |
| transport | reference, pickup, destination, accessible (Boolean), consent=true                      | book/cancel; book → change/cancel                                     |

Zahlungsbeträge verwenden die kleinste Währungseinheit. `feeMinor` ist der simulierte Gebührenanteil, der Rest
der simulierte Empfängeranteil. Eine bereits ausgezahlte Testzahlung kann nicht über diesen vereinfachten
Vertrag erstattet werden. Keine klinischen Inhalte in Referenzen, Zahlungs- oder Transporttestdaten eintragen.

HTTP: 400 Eingabe, 401 Zugang ungültig/abgelaufen, 403 Scope/Berechtigung fehlt, 404 innerhalb des Mandanten
nicht gefunden, 409 Versions-/Zustands-/Belegungskonflikt, 429 Ratenlimit. Alle Antworten sind `no-store`.

## Signierte Webhook-Prüfbeispiele

`POST /integrations/webhooks/{id}/signature-example` liefert JSON-Body, Timestamp, `signature` und einen
zufälligen **einmaligen Testschlüssel**. Kein Netzwerkversand. Signaturvertrag:

```text
v1=hex(HMAC-SHA256(testKey, utf8(timestamp + "." + exactBody)))
```

Empfänger prüfen die exakten Bytes, vergleichen konstantzeitlich und akzeptieren maximal fünf Minuten alte
bzw. 30 Sekunden zukünftige Zeitstempel. Zusätzlich müssen sie Ereignis-IDs dauerhaft deduplizieren. Das
Java-Prüfbeispiel wird gegen Manipulation, falsche Schlüssel und abgelaufene Zeitfenster getestet. Produktive
Empfänger dürfen Schlüssel niemals zusammen mit Ereignissen erhalten; das Rückgabeformat ist ausschließlich
ein lokales Lern-/Prüfwerkzeug.

## Patientenportal

1. Berechtigte Mitarbeiter (`PATIENT_READ` + `CONSENT_MANAGE`) prüfen Identität und sicheren Übergabeweg,
   wählen den Patienten und erstellen eine Einladung.
2. Patient löst den Code einmalig innerhalb von 15 Minuten ein. Neue Einladung widerruft ältere unbenutzte
   Einladungen.
3. Die einstündige Portal-Sitzung verwendet einen eigenen zufälligen Bearer-Schlüssel, nur im Arbeitsspeicher
   der Seite. Keine Cookies, URL-Parameter oder Browser-Speicherung. Neuladen erfordert eine neue Einladung.
4. Eigene Unterlagen: maximal 100 Texte je Patient, 50.000 Zeichen je Bericht. Dateien in der UI: TXT, UTF-8,
   maximal 50 KB. Speicherung und Anzeige als Text, keine HTML-Ausführung.
5. Freigabe an eine aktive behandelnde Person derselben Organisation für 30 Tage. Jeder Mitarbeiterabruf prüft
   die Freigabe erneut sowie `DOCUMENT_READ`, aktive Rolle und Mandant. Widerruf verhindert neue Abrufe,
   entfernt keine bereits angefertigten Kopien.
6. `DELETE /integrations/patients/{id}/portal-access` widerruft Einladungen und Sitzungen. Ablaufbereinigung
   jede Minute; Patientenlöschung entfernt Portalunterlagen, Zugänge und Freigaben über Datenbank-Cascades.

PDF/OCR und freizugebende KI-Quellenentwürfe ergänzen den Textpfad; Einrichtung, zusätzliche Einwilligung und
Grenzen stehen unter [Referenzanbieter und Dokumentprüfung](REFERENCE-PROVIDER.md).

Portalberichte sind von freigegebenen Praxisdokumenten getrennt. Der lokale Simulationspfad `summary` liefert
einen auf 1.200 Zeichen begrenzten, referenzierten **Quellenauszug ohne KI** und `DRAFT_REQUIRES_REVIEW`.
Medizinische Befundung/Diagnose, Training und externer KI-Transfer werden dadurch nicht aktiviert.

## FHIR-Profil

Export nur für Administratoren mit `PATIENT_READ` und `DOCUMENT_READ`, an den aktuellen Mandanten gebunden.
Nur `APPROVED`-Dokumente, keine Notizen, privaten Entwürfe oder Portalberichte. Provenance beschreibt den
Export, nicht einen erfundenen externen Verifizierungsprozess. `fullUrl`-Referenzen liegen innerhalb des
Bundles.

Portalimport akzeptiert nur ein `Bundle` vom Typ `collection`, maximal 200.000 Zeichen / 50 Einträge, genau
einen Patient mit `fullUrl` und eingebettete aktuelle `DocumentReference`-Klartexte. Dokumente müssen auf
diesen Patienten verweisen. Externe URLs, fremde Subjects, PDF und nicht-UTF-8-Inhalte werden abgelehnt.
Vorschau zeigt Originalname und Inhalte; Import verlangt explizite Bestätigung der eigenen Identität. Ergebnis
bleibt ungeprüfte Patientenunterlage mit SHA-256-Quellenfingerabdruck. Es wird kein Praxispatient automatisch
angelegt oder anhand eines Namens verknüpft.

Referenzen: [FHIR R4 DocumentReference](https://hl7.org/fhir/R4/documentreference.html),
[FHIR R4 Bundle](https://hl7.org/fhir/R4/bundle.html),
[SMART App Launch](https://hl7.org/fhir/smart-app-launch/). Die spätere SMART-Anbindung braucht einen
konkreten FHIR-Server, dessen CapabilityStatement, OAuth-Clientregistrierung, Redirect-URIs, Scopes und
Consent-/Widerrufskonzept.

## Vor produktiver Aktivierung

Partnerauswahl und Vertrag, echte Schnittstellendokumentation, Testkonten/Schlüssel, Datenverarbeitung und
Betrieb müssen separat feststehen. Anschließend Anbieteradapter implementieren und gegen deren Sandbox
abnehmen. Das öffentliche Demo-System wird durch diese Codeänderung nicht automatisch neu deployed. Bestehende
Pilot-Release-Gates und Go-live-Prüfungen gelten weiter.
