# Echte Anbieterereignisse

[Dokumentation](README.md) · [Integration Studio](INTEGRATIONS.md) · [Google Calendar](GOOGLE-CALENDAR.md)

Implementiert ist ein eingehender, mandantengetrennter Webhook-Empfang für **Stripe, Cal.com und Svix**. Die
Einrichtung und die letzten 100 empfangenen Ereignisse stehen im Integration Studio. Berechtigung:
`SETTINGS_MANAGE`.

Es gibt keine automatische Anbieterregistrierung. Das Vorhandensein eines Schlüssels bestätigt noch keine
erfolgreiche Zustellung. Ohne Anbieterzugang wurden die Protokolle mit lokal signierten Testnachrichten
geprüft, nicht mit einem echten Konto.

## Einrichtung

1. Im Integration Studio Anbieter, Bezeichnung und bei Stripe `Test` oder `Live` wählen, dann **Event-Zugang
   anlegen**.
2. Die angezeigte HTTPS-Webhook-URL beim Anbieter registrieren. Sie lautet
   `https://<öffentliche-domain>/api/v1/provider-events/<connection-id>`.
3. Den **Webhook-Signaturschlüssel**, nicht den allgemeinen API-Schlüssel, im Backend als die angezeigte
   Umgebungsvariable setzen: `JT_PROVIDER_WEBHOOK_<CONNECTION_ID_OHNE_BINDESTRICHE_IN_GROSSBUCHSTABEN>`. Jede
   Verbindung hat einen eigenen, vom Server vergebenen Variablennamen. Der Benutzer kann keine fremde
   Secret-Referenz auswählen. Werte gelangen weder in die Datenbank noch in API-Antworten oder den Browser.
4. Für Docker Compose kann eine geschützte, Git-ignorierte `.env.provider-events` mit diesen Variablen
   angelegt und `-f compose.provider-events.yaml` zu den bestehenden Compose-Dateien hinzugefügt werden.
   Dateirechte auf den Betreiber beschränken. Das Backend mit denselben Compose-Dateien neu erstellen, damit
   es die Werte erhält. Die normale Compose-`.env` allein reicht nicht: Werte müssen im Backend-Container
   vorhanden sein. Dieses Overlay erfordert die Datei und verändert keine Anbieter-Konten.
5. Beim Anbieter ein Testereignis auslösen und **Ereignisse und Status aktualisieren**. Ein sichtbarer Eingang
   bestätigt Signaturprüfung und dauerhafte Speicherung.
6. **Empfang deaktivieren** sperrt weitere Zustellungen sofort. Zusätzlich den Webhook beim Anbieter
   abschalten. Die bisherige Empfangshistorie bleibt erhalten.

## Anbieterprotokolle

| Anbieter | Prüfung                                                                                                                 | Ereignisschlüssel / Modus                                        |
| -------- | ----------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Stripe   | `Stripe-Signature`: HMAC-SHA256 über Zeitstempel und unveränderten Body; ±5 Minuten; mehrere v1-Signaturen für Rotation | Signierte `id`; `livemode` muss zum gewählten Modus passen       |
| Cal.com  | `X-Cal-Signature-256`: HMAC-SHA256 über unveränderten Body; Hex mit oder ohne `sha256=`                                 | Hash des exakten Bodys; Standardfeld `triggerEvent` erforderlich |
| Svix     | `svix-id`, `svix-timestamp`, `svix-signature`, alternativ `webhook-*`; HMAC-SHA256, Base64-Schlüssel, ±5 Minuten        | Signierte Message-ID; JSON-Feld `type` erforderlich              |

Stripe: Snapshot-JSON-Ereignisse mit `id`, `type`, `livemode`. Cal.com: Standard-JSON-Webhook; abweichende
benutzerdefinierte Vorlagen benötigen weiterhin `triggerEvent`. Cal.com signiert keinen separaten
Zustellzeitstempel: die Signatur allein beweist keine Aktualität. Identische Bodies werden dauerhaft
dedupliziert; eine geänderte Serialisierung kann als neuer Eingang erscheinen. Svix: allgemeine Nachrichten
müssen ein technisches `type`-Feld enthalten. Für Cal.com und Svix wird kein verifizierter Test-/Live-Modus
behauptet.

## API und Betrieb

- `GET/POST /api/v1/integrations/provider-events/connections`: eigene Zugänge anzeigen/anlegen.
- `DELETE /api/v1/integrations/provider-events/connections/{id}`: eigenen Empfang deaktivieren.
- `GET /api/v1/integrations/provider-events`: neueste 100 eigene Ereignisse.
- `POST /api/v1/provider-events/{id}`: öffentlicher, ausschließlich signaturgeprüfter Empfang.
- Antwort `204` erst nach erfolgreichem Commit, auch bei Duplikaten.
- `401`: Signatur/Zeitfenster ungültig; `400`: Format/Modus ungültig; `404`: unbekannt/deaktiviert; `413`:
  über 256 KiB; `429`: mehr als das Budget von 120 Ereignissen mit 120/Minute Nachfüllung; `503`: Schlüssel
  fehlt oder Speicherlimit erreicht.
- Maximal 30 Zugänge je Organisation und 100.000 eindeutige Eingänge je Zugang. Beim Speicherlimit keine
  stille Löschung: Betreiber muss Archivierung/Retention planen. Deduplizierungsdaten nicht ohne
  Berücksichtigung möglicher Wiederholungen löschen.
- Mandantensperre und eindeutiger Datenbankschlüssel verhindern doppelte Einträge bei parallelen Zustellungen.
  Für mehrere Backend-Instanzen geteilten RateLimitStore verwenden.
- Schlüsselrotation: Wert im Backend ersetzen und Backend neu erstellen; Anbieter auf denselben neuen
  Schlüssel umstellen. Keine automatische Secret-Rotation.

## Grenzen

Dies ist eine **Empfangsübersicht**, keine fachliche Synchronisation. Es werden nur Typ, Hash zur
Deduplizierung und Empfangszeit gespeichert. Vollständige Bodies, Patientenangaben und Zahlungsdetails werden
nicht gespeichert oder angezeigt. Termine, Rechnungen und Transportaufträge werden nicht automatisch geändert.
Die Metadaten reichen nicht für eine spätere Wiederverarbeitung vollständiger Events.

Google Calendar hat eine separate [OAuth- und Kalenderanbindung](GOOGLE-CALENDAR.md) mit geprüftem
Benachrichtigungskanal und lesendem Terminabruf. Microsoft Graph, Fonio, Twilio, Mollie und Uber Health
benötigen weiterhin eigene Empfänger bzw. Abonnements/API-Rückprüfungen. Diese Anbieter werden hier nicht mit
ungesicherten generischen Webhooks als verbunden dargestellt.

## Offizielle Quellen (05.10.2026)

- [Stripe Webhooks](https://docs.stripe.com/webhooks)
- [Cal.com Webhook-Signaturen](https://calcom.gitbook.io/docs/core-features/webhooks)
- [Svix Signaturprüfung](https://docs.svix.com/receiving/verifying-payloads/how)

## Anbieter Testumgebungen

Tarife, Kontovoraussetzungen und zeitliche Trial-Grenzen sind keine Eigenschaften des JT-Health-Codes. Vor
Registrierung direkt beim Anbieter prüfen. Die folgenden Links dienen als Einstieg, nicht als Zusage
kostenloser Nutzung.

- [Stripe Sandbox](https://docs.stripe.com/sandboxes): simulierte Zahlungsereignisse ohne Geldbewegung.
- [Svix Tarife](https://www.svix.com/pricing/): verfügbare Testmöglichkeiten und Limits vor Einrichtung
  prüfen.
- [Mollie Testmodus](https://help.mollie.com/hc/en-us/articles/214041689-How-do-I-test-the-payment-methods-and-webhook-on-my-website):
  Testzahlungen ohne Abbuchung; Empfänger in JT Health noch offen.
- [Google Calendar API](https://developers.google.com/workspace/calendar/api/guides/quota): Quoten und
  Bedingungen prüfen; lesender Adapter implementiert, OAuth-Client und Kalenderfreigabe erforderlich.
- [Twilio Trial](https://www.twilio.com/docs/usage/trials): aktuelle Laufzeit, Umfang und Testbeschränkungen
  prüfen; Adapter noch offen.
