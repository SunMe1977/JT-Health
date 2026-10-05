# Vorgaben für reale Anbieter

Stand: 05.10.2026. Im Integration Studio stehen neun recherchierte Anbieter als
standardmäßig sichtbare Vorlagen bereit: Google Calendar, Microsoft 365 / Outlook,
Cal.com, Fonio, Twilio, Stripe, Mollie, Uber Health und Svix.

Die Übersicht lässt sich nach Anbieter, Funktion und Anmeldung durchsuchen sowie
nach Bereich filtern. „Einrichtung vorbereiten“ zeigt Zugangsvoraussetzungen,
Einschränkungen und die offizielle Dokumentation. Die Quelldaten liegen in
`frontend/src/providerPresets.ts`, die Darstellung in
`frontend/src/pages/ProviderPresetsPanel.tsx`.

## Bedeutung des Status

Alle Vorlagen zeigen **Noch nicht verbunden**. Sie aktivieren keine externen
Adapter, speichern keine Zugangsdaten und führen keine Anbieteranfragen aus.
Es wird kein Anbieter automatisch für eine Praxis ausgewählt. Die bestehenden
Simulationen bleiben separat gekennzeichnet.

Vor einer echten Verbindung sind ein Anbieteradapter, geschützte serverseitige
Zugangsdaten, mandantenbezogene Autorisierung sowie erfolgreiche Verbindungs- und
Ablauftests erforderlich. Ein vorhandenes Anbieter-Konto allein aktiviert nichts.

## Auswahlhinweise

- Kalender: bevorzugt das bereits eingesetzte Google- oder Microsoft-System.
- Cal.com: API v2; Funktionen sind tarifabhängig. Das frühere Platform-Angebot
  nimmt laut [Dokumentation](https://cal.com/docs/api-reference/v2/introduction)
  derzeit keine neuen Kunden auf.
- Fonio: dokumentierte API-Tools ermöglichen Abfragen aus einem Telefonassistenten;
  die konkreten JT-Health-Abläufe müssen noch implementiert werden.
- Mollie: für fremde Praxiskonten OAuth statt geteilter API-Schlüssel verwenden.
- Uber Health: Deutschland steht in der offiziellen Verfügbarkeitsliste,
  Österreich nicht. Keine Zusage für betreute Krankenfahrten oder Kassenabrechnung.
  [Regionale Verfügbarkeit](https://help.uber.com/am/business/article/about-uber-health?nodeId=0a1d9924-7ee8-432f-923b-bfc6f2c98d2b)
- Svix ist eine optionale Alternative für den Betrieb der Webhook-Zustellung.

Die jeweiligen offiziellen API-Quellen sind direkt in jeder Vorlage verlinkt.
