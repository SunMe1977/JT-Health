# Vorgaben für reale Anbieter

[Dokumentation](README.md) · [Integration Studio](INTEGRATIONS.md) · [Konfiguration](CONFIGURATION.md)

Stand: 05.10.2026. Im Integration Studio stehen neun recherchierte Anbieter als standardmäßig sichtbare
Vorlagen bereit: Google Calendar, Microsoft 365 / Outlook, Cal.com, Fonio, Twilio, Stripe, Mollie, Uber Health
und Svix.

Die Übersicht lässt sich nach Anbieter, Funktion und Anmeldung durchsuchen sowie nach Bereich filtern.
„Einrichtung vorbereiten“ zeigt Zugangsvoraussetzungen, Einschränkungen und die offizielle Dokumentation. Die
Quelldaten liegen in `frontend/src/providerPresets.ts`, die Darstellung in
`frontend/src/pages/ProviderPresetsPanel.tsx`.

## Bedeutung des Status

Alle Katalogeinträge zeigen **Anbietervorlage**. Sie aktivieren keine externen Adapter, speichern keine
Zugangsdaten und führen keine Anbieteranfragen aus. Es wird kein Anbieter automatisch für eine Praxis
ausgewählt. Die bestehenden Simulationen bleiben separat gekennzeichnet.

Für Stripe, Cal.com und Svix ist ein signaturgeprüfter Event-Empfänger implementiert. Einrichtung und Grenzen
stehen in [PROVIDER-EVENTS.md](PROVIDER-EVENTS.md). Die App zeigt den tatsächlichen Konfigurationszustand bei
den Event-Zugängen. Weitere Anbieter und ausgehende Aktionen benötigen noch eigene Adapter. Ein vorhandenes
Anbieter-Konto allein aktiviert nichts.

Google Calendar besitzt zusätzlich eine eigene [OAuth-Anbindung](GOOGLE-CALENDAR.md) mit Kalenderauswahl,
lesendem Terminabruf und automatisch erneuerten Benachrichtigungskanälen. Der Status steht im Google-Bereich
des Integration Studio.

## Auswahlhinweise

- Kalender: bevorzugt das bereits eingesetzte Google- oder Microsoft-System.
- Cal.com: API v2; Funktionsumfang und Buchbarkeit des gewünschten Angebots vor Einrichtung in der
  [Dokumentation](https://cal.com/docs/api-reference/v2/introduction) prüfen.
- Fonio: dokumentierte API-Tools ermöglichen Abfragen aus einem Telefonassistenten; die konkreten
  JT-Health-Abläufe müssen noch implementiert werden.
- Mollie: für fremde Praxiskonten OAuth statt geteilter API-Schlüssel verwenden.
- Uber Health: regionale Verfügbarkeit und konkrete Transportleistung vor Anbindung prüfen. Keine Zusage für
  betreute Krankenfahrten oder Kassenabrechnung.
  [Regionale Verfügbarkeit](https://help.uber.com/am/business/article/about-uber-health?nodeId=0a1d9924-7ee8-432f-923b-bfc6f2c98d2b)
- Svix ist eine optionale Alternative für den Betrieb der Webhook-Zustellung.

Die jeweiligen offiziellen API-Quellen sind direkt in jeder Vorlage verlinkt.
