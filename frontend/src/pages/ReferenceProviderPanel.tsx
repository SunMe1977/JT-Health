import { useEffect, useRef, useState } from 'react'
import { request } from '../api'
import { actions, actionLabels, sandboxData } from '../integrationApi'
import type { Operation } from '../integrationApi'

type Status = {
  enabled: boolean
  connected: boolean
  subscribed?: boolean
  deliveries: { id: string; event_id: string; state: string; attempts: number }[]
  inbound: { id: string; event_type: string; reference_id: string }[]
}
const call = <T,>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST') =>
  request<T>(`/integrations/reference${path}`, {
    method,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
export default function ReferenceProviderPanel() {
  const [status, setStatus] = useState<Status | null>(null)
  const [operations, setOperations] = useState<Operation[]>([])
  const [kind, setKind] = useState('calendar')
  const [data, setData] = useState(JSON.stringify(sandboxData('calendar'), null, 2))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fhir, setFhir] = useState('')
  const started = useRef(false)
  const load = async () => {
    const value = await call<Status>('')
    setStatus(value)
    setOperations(value.connected ? await call<Operation[]>('/operations') : [])
  }
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true)
    setError('')
    try {
      await work()
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Anfrage fehlgeschlagen')
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    if (started.current) return
    started.current = true
    const params = new URLSearchParams(location.search)
    const code = params.get('reference_code'),
      state = params.get('reference_state')
    if (code || params.has('reference_error')) history.replaceState(null, '', location.pathname)
    void run(async () => {
      if (code && state) await call('/oauth/finish', { code, state })
      if (params.has('reference_error')) throw new Error('Autorisierung abgebrochen')
    })
    // The authorization code is deliberately consumed only once, including React StrictMode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const command = (action: string, previous?: Operation) =>
    run(() =>
      request('/integrations/reference/commands', {
        method: 'POST',
        headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({
          kind: previous?.kind || kind,
          action,
          data: previous ? (action === 'change' ? previous.data : {}) : JSON.parse(data),
          operationId: previous?.id,
          expectedRevision: previous?.revision,
        }),
      }),
    )
  return (
    <section className="card">
      <h2>Verbundener Referenzanbieter · Simulation</h2>
      <p>
        Separater HTTP-Dienst mit OAuth/PKCE, synthetischen FHIR-Daten und signierten Webhooks. Nur Testdaten
        verwenden. Keine realen Buchungen oder Zahlungen.
      </p>
      {error && <p role="alert">{error}</p>}
      {status && !status.enabled && <p>Der Referenzdienst ist auf diesem Server noch nicht aktiviert.</p>}
      {status?.enabled && (
        <>
          <p>{status.connected ? 'Verbunden (Zugang gilt eine Stunde)' : 'Nicht verbunden'}</p>
          <div className="integration-buttons">
            <button
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  const value = await call<{ authorizationPath: string }>('/oauth/start', {})
                  location.assign(value.authorizationPath)
                })
              }
            >
              Simulation über OAuth verbinden
            </button>
            <button disabled={busy} onClick={() => void run(load)}>
              Verbindungsstatus aktualisieren
            </button>
            {status.connected && (
              <button disabled={busy} onClick={() => void run(() => call('', undefined, 'DELETE'))}>
                Verbindung trennen
              </button>
            )}
          </div>
          {status.connected && (
            <>
              <label>
                Ablauf
                <select
                  value={kind}
                  onChange={(e) => {
                    setKind(e.target.value)
                    setData(JSON.stringify(sandboxData(e.target.value), null, 2))
                  }}
                >
                  {Object.entries({
                    calendar: 'Kalender',
                    voice: 'Telefonie',
                    payment: 'Zahlung',
                    transport: 'Transport',
                  }).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Synthetische Testdaten
                <textarea rows={7} value={data} onChange={(e) => setData(e.target.value)} />
              </label>
              <button disabled={busy} onClick={() => void command('create')}>
                Beim Referenzanbieter anlegen
              </button>
              {operations.map((operation) => (
                <article key={operation.id} className="integration-operation">
                  <p>
                    {operation.kind} · {operation.state} · Version {operation.revision}
                  </p>
                  <div className="integration-buttons">
                    {(actions[operation.state] || []).map((action) => (
                      <button key={action} disabled={busy} onClick={() => void command(action, operation)}>
                        {actionLabels[action] || action}
                      </button>
                    ))}
                  </div>
                </article>
              ))}
              <h3>Signierte Zustellungen</h3>
              <div className="integration-buttons">
                <button
                  disabled={busy || status.subscribed}
                  onClick={() => void run(() => call('/webhooks/subscribe', {}))}
                >
                  Webhook abonnieren
                </button>
                <button
                  disabled={busy || !status.subscribed}
                  onClick={() => void run(() => call('/webhooks/test', { failures: 2 }))}
                >
                  Zustellung mit zwei Fehlern testen
                </button>
                <button
                  disabled={busy}
                  onClick={() => void run(async () => setFhir(JSON.stringify(await call('/smart'), null, 2)))}
                >
                  Synthetische SMART/FHIR-Daten abrufen
                </button>
              </div>
              <p>
                Zustellungen laufen automatisch im Hintergrund. Zum Prüfen den Verbindungsstatus
                aktualisieren.
              </p>
              {status.deliveries.map((event) => (
                <p key={event.id} data-event-id={event.event_id}>
                  {event.state} · {event.attempts} Versuche
                </p>
              ))}
              {status.inbound.map((event) => (
                <p key={event.id} data-reference-id={event.reference_id}>
                  Empfangen: {event.event_type}
                </p>
              ))}
              {fhir && <pre>{fhir}</pre>}
            </>
          )}
        </>
      )}
    </section>
  )
}
