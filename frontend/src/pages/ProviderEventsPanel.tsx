import { useEffect, useState } from 'react'
import { request } from '../api'

type Connection = {
  id: string
  provider: string
  name: string
  mode: string
  disabled: boolean
  secretConfigured: boolean
  secretEnvironmentVariable: string
  endpoint: string
}
type Event = {
  id: string
  connectionName: string
  provider: string
  mode: string
  eventType: string
  receivedAt: string
}
const names: Record<string, string> = { stripe: 'Stripe', 'cal-com': 'Cal.com', svix: 'Svix' }
const base = '/integrations/provider-events'

export default function ProviderEventsPanel() {
  const [connections, setConnections] = useState<Connection[]>([])
  const [events, setEvents] = useState<Event[]>([])
  const [provider, setProvider] = useState('stripe')
  const [name, setName] = useState('')
  const [mode, setMode] = useState('test')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const load = async () => {
    const [c, e] = await Promise.all([request<Connection[]>(`${base}/connections`), request<Event[]>(base)])
    setConnections(c)
    setEvents(e)
    setLoaded(true)
  }
  useEffect(() => {
    load().catch(() => setError('Anbieterereignisse konnten nicht geladen werden.'))
  }, [])
  const run = async (action: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await action()
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Aktion fehlgeschlagen')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section aria-labelledby="provider-events-heading">
      <h2 id="provider-events-heading">Anbieterereignisse empfangen</h2>
      <p>
        Signierte Webhooks von Stripe, Cal.com und Svix können hier empfangen werden. Ein empfangenes Event
        ändert noch keine Termine oder Zahlungsstände in JT Health.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void run(async () => {
            await request(`${base}/connections`, {
              method: 'POST',
              body: JSON.stringify({ provider, name, mode }),
            })
            setName('')
          })
        }}
      >
        <fieldset disabled={busy}>
          <legend>Event-Zugang einrichten</legend>
          <div className="integration-grid">
            <label>
              Anbieter
              <select value={provider} onChange={(e) => setProvider(e.target.value)}>
                {Object.entries(names).map(([id, title]) => (
                  <option key={id} value={id}>
                    {title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Bezeichnung
              <input
                required
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Zum Beispiel Praxis – Testkonto"
              />
            </label>
            {provider === 'stripe' && (
              <label>
                Stripe-Modus
                <select value={mode} onChange={(e) => setMode(e.target.value)}>
                  <option value="test">Test</option>
                  <option value="live">Live</option>
                </select>
              </label>
            )}
          </div>
          <button type="submit" disabled={!name.trim()}>
            Event-Zugang anlegen
          </button>
        </fieldset>
      </form>
      {error && <p role="alert">{error}</p>}
      <button disabled={busy} onClick={() => void run(async () => {})}>
        Ereignisse und Status aktualisieren
      </button>
      <div className="integration-grid">
        {connections.map((connection) => (
          <article className="card" key={connection.id}>
            <h3>{connection.name}</h3>
            <p>
              {names[connection.provider]} ·{' '}
              {connection.mode === 'provider'
                ? 'Modus vom Anbieter bestimmt'
                : connection.mode === 'test'
                  ? 'Test'
                  : 'Live'}
            </p>
            <p>
              <strong>
                {connection.disabled
                  ? 'Deaktiviert'
                  : connection.secretConfigured
                    ? 'Empfang bereit – Anbieterzustellung noch separat prüfen'
                    : 'Signaturschlüssel fehlt'}
              </strong>
            </p>
            {!connection.disabled && (
              <>
                <label>
                  Webhook-URL beim Anbieter eintragen
                  <input readOnly value={new URL(connection.endpoint, window.location.origin).href} />
                </label>
                <details>
                  <summary>Signaturschlüssel auf dem Server hinterlegen</summary>
                  <p>
                    Den Webhook-Signaturschlüssel des Anbieters als folgende Umgebungsvariable im Backend
                    setzen und das Backend neu starten. Den geheimen Wert nicht in dieses Formular eintragen.
                  </p>
                  <pre>{connection.secretEnvironmentVariable}</pre>
                  <p>
                    Danach beim Anbieter ein Testereignis auslösen und diese Liste aktualisieren. Eine
                    vorhandene Konfiguration allein bestätigt keine erfolgreiche Zustellung.
                  </p>
                </details>
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(() => request(`${base}/connections/${connection.id}`, { method: 'DELETE' }))
                  }
                >
                  Empfang deaktivieren
                </button>
              </>
            )}
          </article>
        ))}
      </div>
      <h3>Zuletzt empfangene Ereignisse</h3>
      <p>
        Bis zu 100 signaturgeprüfte Eingänge. Gespeichert werden Ereignistyp und Empfangszeit, keine
        vollständigen Anbieter- oder Patientendaten.
      </p>
      {loaded && events.length === 0 && <p>Noch keine Anbieterereignisse empfangen.</p>}
      {!loaded && !error && <p role="status">Ereignisse werden geladen …</p>}
      {events.map((event) => (
        <article className="integration-operation" key={event.id}>
          <strong>{event.eventType}</strong>
          <p>
            {event.connectionName} · {names[event.provider]} ·{' '}
            {event.mode === 'provider' ? 'Anbietermodus' : event.mode}
          </p>
          <time dateTime={event.receivedAt}>{new Date(event.receivedAt).toLocaleString('de-DE')}</time>
          <p>Signatur geprüft · empfangen</p>
        </article>
      ))}
    </section>
  )
}
