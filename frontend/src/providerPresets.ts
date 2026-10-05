export const providerCategories = ['Kalender', 'Telefonie', 'Zahlungen', 'Transport', 'Webhooks'] as const

type ProviderPreset = {
  id: string
  name: string
  category: (typeof providerCategories)[number]
  description: string
  authentication: string
  requirements: string[]
  note: string
  docs: string
}

// Public preparation metadata only. These presets do not enable adapters or contain credentials.
export const providerPresets: ProviderPreset[] = [
  {
    id: 'google-calendar',
    name: 'Google Calendar',
    category: 'Kalender',
    description: 'Termine und Kalender über die Google Calendar API anbinden.',
    authentication: 'OAuth 2.0',
    requirements: [
      'Google-Cloud-Projekt mit aktivierter Calendar API',
      'OAuth-Client und registrierte Weiterleitungsadresse',
      'Kalenderauswahl und Freigabe durch den Kontoinhaber',
    ],
    note: 'Für Praxen mit bestehenden Google-Kalendern. Berechtigungen auf die benötigten Kalenderfunktionen begrenzen.',
    docs: 'https://developers.google.com/workspace/calendar/api/auth',
  },
  {
    id: 'microsoft-calendar',
    name: 'Microsoft 365 / Outlook',
    category: 'Kalender',
    description: 'Termine, Verfügbarkeiten und Kalenderänderungen über Microsoft Graph.',
    authentication: 'OAuth 2.0',
    requirements: [
      'App-Registrierung in Microsoft Entra',
      'Client-ID, Mandant und registrierte Weiterleitungsadresse',
      'Kalenderberechtigungen und erforderliche Zustimmung',
    ],
    note: 'Für Praxen mit bestehenden Microsoft-Kalendern. Die erforderliche Zustimmung hängt von den gewählten Berechtigungen ab.',
    docs: 'https://learn.microsoft.com/en-us/graph/outlook-calendar-concept-overview',
  },
  {
    id: 'cal-com',
    name: 'Cal.com',
    category: 'Kalender',
    description: 'Terminbuchung und Verfügbarkeiten über API v2.',
    authentication: 'OAuth 2.0 oder API-Schlüssel',
    requirements: [
      'Cal.com-Konto mit passendem Funktionsumfang',
      'OAuth-Client oder serverseitiger API-Schlüssel',
      'Terminart und zugehöriger Kalender',
    ],
    note: 'API v2 verwenden. Das bisherige Platform-Angebot nimmt laut Dokumentation keine neuen Kunden auf; Funktionen sind tarifabhängig.',
    docs: 'https://cal.com/docs/api-reference/v2/introduction',
  },
  {
    id: 'fonio',
    name: 'Fonio',
    category: 'Telefonie',
    description: 'Ein Telefonassistent fragt während des Gesprächs Informationen über unsere API ab.',
    authentication: 'API-Tool im Fonio-Assistenten',
    requirements: [
      'Fonio-Konto und eingerichteter Assistent',
      'Freigegebene JT-Health-Endpunkte für die benötigten Aktionen',
      'Authentifizierung und Parameter des API-Tools',
    ],
    note: 'Die dokumentierte API-Tool-Funktion ist ein Ausgangspunkt. Der konkrete Ablauf und die Berechtigungen müssen mit einem Testkonto geprüft werden.',
    docs: 'https://www.fonio.ai/de/news-cool-stuff/api-requests-mit-fonio---so-funktionierts-schritt-fur-schritt/',
  },
  {
    id: 'twilio',
    name: 'Twilio',
    category: 'Telefonie',
    description: 'Eigene Anrufabläufe, Weiterleitungen und Statusmeldungen programmieren.',
    authentication: 'API-Key SID und Secret',
    requirements: [
      'Twilio-Konto und geeignete Rufnummer',
      'Account SID und serverseitige API-Zugangsdaten',
      'HTTPS-Endpunkte für Anrufsteuerung und Rückmeldungen',
    ],
    note: 'Telefonie-Bausteine für eigene Abläufe; ein vollständiger KI-Telefonassistent erfordert zusätzliche Umsetzung.',
    docs: 'https://www.twilio.com/docs/voice/api',
  },
  {
    id: 'stripe',
    name: 'Stripe',
    category: 'Zahlungen',
    description: 'Zahlungsabläufe zunächst mit getrennten Testzugängen vorbereiten.',
    authentication: 'Serverseitiger API-Schlüssel',
    requirements: [
      'Stripe-Konto',
      'Testschlüssel für die Entwicklung',
      'Webhook-Endpunkt mit Signaturprüfung',
    ],
    note: 'Produktivzahlungen erst nach Händlerfreischaltung und geprüftem Zahlungsablauf. Mehrere Praxiskonten benötigen ein eigenes Anbindungskonzept.',
    docs: 'https://docs.stripe.com/api/authentication',
  },
  {
    id: 'mollie',
    name: 'Mollie',
    category: 'Zahlungen',
    description: 'Zahlungsprofil mit Test- und Live-Modus anbinden.',
    authentication: 'API-Schlüssel oder OAuth 2.0',
    requirements: [
      'Mollie-Konto und Zahlungsprofil',
      'Testzugang für das eigene Konto',
      'OAuth-Anwendung für die Anbindung fremder Praxiskonten',
    ],
    note: 'Mollie empfiehlt für Drittanbieterintegrationen OAuth. Test- und Produktivbetrieb getrennt halten.',
    docs: 'https://docs.mollie.com/reference/authentication',
  },
  {
    id: 'uber-health',
    name: 'Uber Health',
    category: 'Transport',
    description: 'Fahrtangebote und Fahrten für Patienten über die Health API verwalten.',
    authentication: 'OAuth 2.0 Client Credentials',
    requirements: [
      'Uber-Health-Organisationskonto und API-Zugang',
      'Client-ID und Client-Secret',
      'Bestätigte regionale Verfügbarkeit und Sandbox-Zugang',
    ],
    note: 'Deutschland wird als verfügbar genannt, Österreich nicht. Medizinisch betreute Krankenfahrten und Kassenabrechnung sind damit nicht zugesichert.',
    docs: 'https://developer.uber.com/docs/health/introduction',
  },
  {
    id: 'svix',
    name: 'Svix',
    category: 'Webhooks',
    description: 'Zustellung von Ereignissen an angeschlossene Systeme auslagern.',
    authentication: 'Serverseitiger API-Zugang',
    requirements: ['Svix-Projekt', 'Serverseitige Zugangsdaten', 'Empfänger-Endpunkte und Signaturprüfung'],
    note: 'Optionaler Zustelldienst. Ereignistypen und erlaubte Inhalte müssen vor der Aktivierung festgelegt werden.',
    docs: 'https://docs.svix.com/introduction',
  },
]
