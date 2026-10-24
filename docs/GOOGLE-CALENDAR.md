# Google Calendar: lesende Anbindung

[Dokumentation](README.md) · [Integration Studio](INTEGRATIONS.md) · [Betrieb](OPERATIONS.md)

Stand: 05.10.2026. Implementiert sind OAuth mit PKCE, Kalenderauswahl, Token-Erneuerung, lesender Terminabruf,
Google-Push-Benachrichtigungen sowie automatische Erneuerung der Benachrichtigungskanäle. Pro Organisation
wird ein Google-Konto mit einem ausgewählten Kalender verbunden. Verwaltung und Zugriff erfordern
`SETTINGS_MANAGE`. Die Freigabe ist organisationsweit für diese Administratoren nutzbar, nicht nur für den
Benutzer, der sich bei Google anmeldet.

## Google-Projekt einrichten

1. Google-Cloud-Projekt erstellen und **Google Calendar API** aktivieren.
2. OAuth-Zustimmungsbildschirm konfigurieren. Für einen Testbetrieb den verwendeten Google-Account als
   Testnutzer zulassen, soweit der gewählte App-Typ dies erfordert.
3. OAuth-Client vom Typ **Webanwendung** erstellen.
4. Exakt diese autorisierte Weiterleitungs-URI eintragen:
   `https://<öffentliche-jt-health-domain>/integrations`. Bei der bisherigen Demo-Domain wäre dies
   `https://jt-health.diskraptor.com/integrations`.
5. Ausschließlich diese Leserechte verwenden:
   - `https://www.googleapis.com/auth/calendar.calendarlist.readonly`
   - `https://www.googleapis.com/auth/calendar.events.readonly`

Google kann für die Veröffentlichung einer externen OAuth-App eine Verifizierung verlangen. Im OAuth-Testmodus
können Refresh-Tokens nach sieben Tagen ablaufen; dann erneut verbinden. Ein Google-Konto wurde im Rahmen der
Implementierung nicht registriert oder freigegeben.

## Backend konfigurieren

Vier Umgebungsvariablen werden benötigt:

| Variable                         | Wert                                                                         |
| -------------------------------- | ---------------------------------------------------------------------------- |
| `GOOGLE_CALENDAR_CLIENT_ID`      | OAuth-Client-ID der Webanwendung                                             |
| `GOOGLE_CALENDAR_CLIENT_SECRET`  | Client-Secret, nur im Backend                                                |
| `GOOGLE_CALENDAR_PUBLIC_URL`     | Öffentliche HTTPS-Origin ohne Pfad, z. B. `https://jt-health.diskraptor.com` |
| `GOOGLE_CALENDAR_ENCRYPTION_KEY` | Eigener kryptografisch zufälliger Schlüssel: 32 Bytes, Base64-kodiert        |

Keine Beispielgeheimnisse verwenden. Der Verschlüsselungsschlüssel muss bei Neustarts erhalten bleiben und
geschützt gesichert werden. Ohne ihn können gespeicherte Tokens nicht mehr entschlüsselt werden. Keine
Geheimnisse in Git, Browser-Speicher oder Chat kopieren.

Docker Compose: Werte in der geschützten, Git-ignorierten `.env.google-calendar` ablegen,
`-f compose.google-calendar.yaml` zu den bestehenden Compose-Dateien hinzufügen und das Backend mit denselben
Dateien neu erstellen. Eine Compose-`.env` allein übergibt diese Werte nicht automatisch an den Container.

Die öffentliche Adresse benötigt ein gültiges HTTPS-Zertifikat. Proxy und Firewall müssen
`POST /api/v1/google-calendar/events` mit den `X-Goog-*`-Headern durchlassen. Google akzeptiert keine
selbstsignierten Zertifikate. Es werden keine beliebigen API-Zieladressen akzeptiert: die ausgehenden
Google-Hosts sind im Client festgelegt.

## Bedienung

1. Einstellungen → Integration Studio → Google Calendar öffnen.
2. **Mit Google verbinden**, gewünschtes Google-Konto wählen und Leserechte erteilen.
3. **Freigegebene Kalender laden**, Kalender auswählen und Änderungen abonnieren.
4. **Kommende Termine aus Google laden** zeigt die ersten 50 kommenden Termine einschließlich laufender
   Termine, deren Ende noch nicht erreicht ist. Weitere Termine werden als Hinweis gekennzeichnet. Termintexte
   werden nur für diese Antwort abgerufen, nicht dauerhaft in JT Health gespeichert.
5. Einen synthetischen Termin in Google erstellen/ändern und **Google-Status aktualisieren**. Ein
   Änderungshinweis bestätigt den Kanalempfang. Die Termine werden erst beim erneuten Laden aktualisiert.
6. **Google-Verbindung trennen** entfernt lokale Tokens, Kanäle und Hinweise sofort und versucht anschließend
   den Widerruf bei Google. Scheitert dieser, zeigt die App ausdrücklich an, dass die Freigabe zusätzlich im
   Google-Konto zu widerrufen ist.

## Sicherheits- und Betriebsverhalten

- OAuth-State ist zehn Minuten gültig, an Organisation und Benutzer gebunden und nach erfolgreicher Anmeldung
  verbraucht. Nur ein ausstehender State pro Organisation.
- S256-PKCE; Refresh-/Access-Tokens und PKCE-Verifier liegen AES-256-GCM-verschlüsselt in der Datenbank. Die
  Organisation wird kryptografisch als Zusatzkontext gebunden.
- API-Antworten enthalten keine Tokens; Google-Fehlerantworten werden nicht an Browser oder Logs
  durchgereicht. Termindaten-Antworten tragen `Cache-Control: no-store`.
- Google-Push-Nachrichten haben keinen Body und keine HMAC-Signatur. Es werden der geheime zufällige
  Kanaltoken, Kanal-ID, serverseitig bestätigte Resource-ID, Ablaufdatum und Nachrichtennummer geprüft. Dies
  ist keine Google-Signaturprüfung.
- Eine frühe `sync`-Nachricht vor Abschluss des `watch`-Aufrufs wird nach Tokenprüfung quittiert, bindet aber
  keine Resource-ID und erzeugt keinen Änderungseintrag.
- Wiederholte oder ältere Nachrichtennummern werden ignoriert. Nummern müssen nicht lückenlos sein. Ein
  Hinweis sagt nicht, welcher Termin geändert wurde.
- Gespeichert werden Kalender-ID, Kanalmetadaten und die letzten 100 Hinweise pro Organisation. Keine
  vollständigen Kalenderereignisse, Beschreibungen oder Teilnehmer.
- Kanäle werden für bis zu sieben Tage angefordert. Das von Google zurückgemeldete Ablaufdatum ist maßgeblich.
  Ein Scheduler prüft jede Minute und erneuert vor Ablauf (normalerweise eine Stunde vorher); Fehler werden
  nach 15 Minuten erneut versucht. Eine fehlgeschlagene Erneuerung lässt den bisherigen Kanal bis zu dessen
  Ablauf aktiv.
- Alte Kanäle werden lokal deaktiviert und bei Google nach Möglichkeit gestoppt. Schlägt das Stoppen fehl,
  werden deren Nachrichten lokal abgewiesen und die Kanäle laufen bei Google aus. Konkurrierende
  Auswahl/Trennung wird vor Aktivierung geprüft.
- Bedienaktionen: 30 Anfragen Budget, 30/Minute Nachfüllung je Organisation; Benachrichtigungen: 120/Minute je
  Kanal. Mehrere Instanzen benötigen den geteilten RateLimitStore. Google-Requests haben Zeit- und
  Antwortgrößenlimits.

## Grenzen und Nachweis

Die Verbindung ist **lesend**. Sie erstellt, ändert oder löscht keine Termine und ordnet Google-Termine nicht
automatisch JT-Health-Patienten zu. Es gibt keinen lokalen synchronisierten Kalenderbestand und deshalb keinen
inkrementellen `syncToken`-Abgleich. Push-Hinweise sind kein lückenloses Ereignisprotokoll; die aktuelle
Terminansicht kommt bei jedem Abruf direkt von Google.

Tests prüfen OAuth-/Mandantengrenzen, Verschlüsselung, Token-Refresh, Kanalwechsel, frühe Benachrichtigungen,
Wiederholungen, abgelaufene Kanäle und Trennung bei Google-Ausfall mit simulierten Google-Antworten. Der
öffentliche Callback wird zusätzlich über einen echten lokalen HTTP-Aufruf geprüft. Ein Live-End-to-End-Test
mit Google bleibt bis zur Bereitstellung des OAuth-Clients und Kalenderfreigabe offen.

## Offizielle Quellen

- [OAuth-Webanwendungen](https://developers.google.com/identity/protocols/oauth2/web-server)
- [Google Calendar Push](https://developers.google.com/workspace/calendar/api/guides/push)
- [Events watch](https://developers.google.com/workspace/calendar/api/v3/reference/events/watch)
- [Kalenderliste](https://developers.google.com/workspace/calendar/api/v3/reference/calendarList/list)
- [Terminliste](https://developers.google.com/workspace/calendar/api/v3/reference/events/list)
