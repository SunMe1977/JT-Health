import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { integrationApi as integrations, sandboxData, actions, actionLabels } from '../integrationApi'
import type { Adapter, Client, Operation, Webhook, Report } from '../integrationApi'
import { useAuth } from '../auth'
import { hasPermission } from '../rolePermissions'
import './integrations.css'
import ReferenceProviderPanel from './ReferenceProviderPanel'
import ProviderPresetsPanel from './ProviderPresetsPanel'
import ProviderEventsPanel from './ProviderEventsPanel'

const labels: Record<string, string> = {
  calendar: 'Kalender',
  voice: 'Telefonie',
  payment: 'Zahlung',
  transport: 'Transport',
}
export default function IntegrationStudio() {
  const { user } = useAuth()
  const [adapters, setAdapters] = useState<Adapter[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [operations, setOperations] = useState<Operation[]>([])
  const [webhooks, setWebhooks] = useState<Webhook[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [kind, setKind] = useState('calendar')
  const [data, setData] = useState(() => JSON.stringify(sandboxData('calendar'), null, 2))
  const [name, setName] = useState('')
  const [purpose, setPurpose] = useState('')
  const [scopes, setScopes] = useState(['sandbox:read'])
  const [token, setToken] = useState('')
  const [patients, setPatients] = useState<{ id: number; firstName: string; lastName: string }[]>([])
  const [patient, setPatient] = useState(0)
  const [verified, setVerified] = useState(false)
  const [invitation, setInvitation] = useState('')
  const [reports, setReports] = useState<Report[]>([])
  const [result, setResult] = useState('')
  const load = async () => {
    const [a, c, o, w] = await Promise.all([
      integrations.adapters(),
      integrations.clients(),
      integrations.operations(),
      integrations.webhooks(),
    ])
    setAdapters(a)
    setClients(c)
    setOperations(o)
    setWebhooks(w)
  }
  useEffect(() => {
    load().catch((e) => setError(e.message))
    if (hasPermission(user, 'PATIENT_READ'))
      api
        .patientsPage(0, 200)
        .then((page) => setPatients(page.content))
        .catch((e) => setError(e.message))
  }, [user])
  const run = async (work: () => Promise<unknown>) => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await work()
      await load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Aktion fehlgeschlagen')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="integration-studio">
      <header>
        <p className="muted">JT Health · Integration Studio</p>
        <h1>Systeme verbinden</h1>
        <p>Zugänge verwalten, Abläufe testen und Patientenunterlagen kontrolliert austauschen.</p>
        <Link to="/settings">Zurück zu Einstellungen</Link>
      </header>
      <ProviderPresetsPanel />
      <ProviderEventsPanel />
      <div className="integration-notice">
        <strong>Sandbox für externe Anbieter</strong>
        <p>
          Kalender, Telefonie, Zahlungen, Transport und Webhook-Zustellungen sind lokale Tests. Keine externen
          Buchungen, Geldbewegungen oder Nachrichten. Nur synthetische Angaben verwenden. Microsoft, Cal.com
          und Fonio sind mögliche Anbieter, keine aktiven Verbindungen.
        </p>
      </div>
      <ReferenceProviderPanel />
      {error && (
        <div role="alert" className="card">
          {error}
          <button onClick={() => void run(load)} disabled={busy}>
            Neu laden
          </button>
        </div>
      )}
      <section aria-labelledby="modules">
        <h2 id="modules">Module und Verbindungsstatus</h2>
        <div className="integration-grid">
          {adapters.map((a) => (
            <article className="card" key={a.name}>
              <strong>{labels[a.name] || a.name}</strong>
              <p>{a.description}</p>
              <span className="integration-status">{a.status}</span>
            </article>
          ))}
        </div>
      </section>
      <section className="card">
        <h2>Ablauf testen</h2>
        <p>
          Ein Kalender-Hold gilt zehn Minuten. Telefonanfragen benötigen immer eine menschliche Übergabe.
          Transporte benötigen eine ausdrückliche Freigabe im Testdatensatz.
        </p>
        <label>
          Modul
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value)
              setData(JSON.stringify(sandboxData(e.target.value), null, 2))
            }}
          >
            {Object.entries(labels).map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Testdaten (JSON)
          <textarea rows={9} value={data} onChange={(e) => setData(e.target.value)} spellCheck={false} />
        </label>
        <button
          disabled={busy}
          onClick={() =>
            void run(async () => {
              const created = await integrations.command(kind, 'create', JSON.parse(data))
              setResult(`Testvorgang ${created.id}: ${created.state}`)
            })
          }
        >
          Testvorgang anlegen
        </button>
        {kind === 'calendar' && (
          <button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const d = JSON.parse(data)
                const free = await integrations.availability(d.resource, d.start, d.end)
                setResult(
                  free.available ? 'Zeitraum in der Sandbox frei.' : 'Zeitraum in der Sandbox belegt.',
                )
              })
            }
          >
            Verfügbarkeit prüfen
          </button>
        )}
        <button
          disabled={busy}
          onClick={() => {
            if (window.confirm('Alle Sandbox-Vorgänge und ihre Testereignisse dieses Mandanten löschen?'))
              void run(async () => {
                await integrations.reset()
                setResult('Sandbox zurückgesetzt.')
              })
          }}
        >
          Sandbox zurücksetzen
        </button>
        <p role="status">{result}</p>
        <div className="integration-grid">
          {operations.map((o) => (
            <article className="integration-operation" key={o.id}>
              <h3>
                {labels[o.kind]} · {o.state}
              </h3>
              <small>
                {o.id} · Version {o.revision}
              </small>
              <pre>{JSON.stringify(o.data, null, 2)}</pre>
              <div className="integration-buttons">
                {(actions[o.state] || []).map((action) => (
                  <button
                    key={action}
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        await integrations.command(
                          o.kind,
                          action,
                          action === 'change' ? JSON.parse(data) : {},
                          o,
                        )
                      })
                    }
                  >
                    {actionLabels[action]}
                  </button>
                ))}
              </div>
              {o.state === 'BOOKED' && (
                <small>
                  Für eine Änderung zuerst Transport auswählen und die neuen Testdaten oben eingeben.
                </small>
              )}
            </article>
          ))}
        </div>
      </section>
      <section className="card">
        <h2>API-Zugänge</h2>
        <p>
          Nur Sandbox-Zugriff. Zugang ist 30 Tage gültig; das Geheimnis erscheint einmalig. Zum Rotieren einen
          Ersatz ausstellen, Verbraucher umstellen und alten Zugang widerrufen.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void run(async () => {
              const issued = await integrations.issue(name, purpose, scopes)
              setToken(issued.token)
              setName('')
              setPurpose('')
            })
          }}
        >
          <label>
            Name
            <input required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Zweck
            <input required maxLength={200} value={purpose} onChange={(e) => setPurpose(e.target.value)} />
          </label>
          <fieldset>
            <legend>Erlaubte Zugriffe</legend>
            {[
              'sandbox:read',
              'calendar:read',
              'calendar:write',
              'voice:write',
              'payment:write',
              'transport:write',
            ].map((scope) => (
              <label className="integration-check" key={scope}>
                <input
                  type="checkbox"
                  checked={scopes.includes(scope)}
                  onChange={(e) =>
                    setScopes(e.target.checked ? [...scopes, scope] : scopes.filter((s) => s !== scope))
                  }
                />
                {scope}
              </label>
            ))}
          </fieldset>
          <button disabled={busy || !scopes.length}>Zugang ausstellen</button>
        </form>
        {token && (
          <div role="status">
            <label>
              Einmaliges Geheimnis
              <input readOnly value={token} autoComplete="off" />
            </label>
            <button onClick={() => setToken('')}>Geheimnis ausblenden</button>
          </div>
        )}
        {clients.map((c) => (
          <article className="integration-operation" key={c.id}>
            <strong>{c.name}</strong>
            <p>
              {c.purpose} · {c.scopes.join(', ')}
            </p>
            <small>Gültig bis {new Date(c.expiresAt).toLocaleString()}</small>{' '}
            {c.revoked ? (
              <span>Widerrufen</span>
            ) : (
              <button disabled={busy} onClick={() => void run(() => integrations.revoke(c.id))}>
                Widerrufen
              </button>
            )}
          </article>
        ))}
      </section>
      <section className="card">
        <h2>Webhook-Outbox</h2>
        <p>
          Ereignisse bleiben mandantengetrennt gespeichert. Zustellung und Fehler lassen sich lokal testen;
          nach fünf Versuchen stoppt der Test. Ein externer Versand ist nicht eingerichtet.
        </p>
        {!webhooks.length && <p>Noch keine Ereignisse.</p>}
        {webhooks.map((w) => (
          <article className="integration-operation" key={w.id}>
            <strong>{w.event_type}</strong>
            <p>
              {w.state} · {w.attempts} Versuche
            </p>
            <div className="integration-buttons">
              <button
                disabled={busy || w.state === 'DELIVERED_SANDBOX' || w.attempts >= 5}
                onClick={() => void run(() => integrations.deliver(w.id, false))}
              >
                Erfolg simulieren
              </button>
              <button
                disabled={busy || w.state === 'DELIVERED_SANDBOX' || w.attempts >= 5}
                onClick={() => void run(() => integrations.deliver(w.id, true))}
              >
                Fehler simulieren
              </button>
            </div>
          </article>
        ))}
      </section>
      <section className="card">
        <h2>Patientenportal und FHIR</h2>
        <p>
          Einladungen erst nach Identitätsprüfung persönlich übergeben. Die Einladung gilt 15 Minuten und
          einmalig, die Sitzung eine Stunde. Patientinnen und Patienten geben eigene Unterlagen gezielt frei.
        </p>
        <label>
          Patient
          <select
            value={patient}
            onChange={(e) => {
              setPatient(Number(e.target.value))
              setVerified(false)
              setInvitation('')
              setReports([])
              setResult('')
            }}
          >
            <option value={0}>Bitte auswählen</option>
            {patients.map((p) => (
              <option key={p.id} value={p.id}>
                {p.lastName}, {p.firstName}
              </option>
            ))}
          </select>
        </label>
        {hasPermission(user, 'CONSENT_MANAGE') && (
          <>
            <label className="integration-check">
              <input type="checkbox" checked={verified} onChange={(e) => setVerified(e.target.checked)} />
              Identität und sicheren Übergabeweg geprüft
            </label>
            <div className="integration-buttons">
              <button
                disabled={busy || !patient || !verified}
                onClick={() =>
                  void run(async () =>
                    setInvitation((await integrations.invite(patient, verified)).invitation),
                  )
                }
              >
                Einladung erstellen
              </button>
              <button
                disabled={busy || !patient}
                onClick={() =>
                  void run(async () => {
                    await integrations.revokePortal(patient)
                    setInvitation('')
                  })
                }
              >
                Alle Portalzugänge widerrufen
              </button>
            </div>
          </>
        )}
        {invitation && (
          <label>
            Einladungscode (vertraulich)
            <input readOnly value={invitation} />
          </label>
        )}
        <p>
          <Link to="/patient-portal" target="_blank" rel="noopener noreferrer">
            Patientenportal öffnen
          </Link>
        </p>
        <div className="integration-buttons">
          <button
            disabled={busy || !patient}
            onClick={() =>
              void run(async () => {
                setReports([])
                setReports(await integrations.shared(patient))
              })
            }
          >
            Für mich freigegebene Berichte
          </button>
          {user?.role === 'ADMIN' && (
            <button
              disabled={busy || !patient}
              onClick={() =>
                void run(async () => {
                  const bundle = await integrations.fhir(patient)
                  const url = URL.createObjectURL(
                    new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/fhir+json' }),
                  )
                  const a = document.createElement('a')
                  a.href = url
                  a.download = `patient-${patient}-fhir.json`
                  a.click()
                  setTimeout(() => URL.revokeObjectURL(url), 1000)
                })
              }
            >
              FHIR-Export herunterladen
            </button>
          )}
        </div>
        {reports.map((r) => (
          <article key={r.id}>
            <h3>{r.title}</h3>
            <pre>{r.content}</pre>
          </article>
        ))}
      </section>
      <section className="card">
        <h2>Entwicklerportal · API v1</h2>
        <p>
          Basis: <code>/api/v1/connect</code>. Bearer-Zugang und Scope erforderlich. Schreibzugriffe benötigen
          einen eindeutigen <code>Idempotency-Key</code>. Wiederholung mit identischen Daten liefert dasselbe
          Ergebnis; geänderte Daten mit demselben Schlüssel führen zu HTTP 409.
        </p>
        <pre>{`GET /api/v1/connect/operations\nAuthorization: Bearer <SANDBOX_TOKEN>\n\nPOST /api/v1/connect/commands\nAuthorization: Bearer <SANDBOX_TOKEN>\nIdempotency-Key: <UUID>\nContent-Type: application/json\n\n${JSON.stringify({ kind: 'voice', action: 'create', data: { reference: 'TEST-001', consent: false, callbackRequested: true } }, null, 2)}`}</pre>
        <p>
          Folgeaktionen: <code>operationId</code> und <code>expectedRevision</code> aus dem Ergebnis angeben.
          Limit: 120 Anfragen pro Minute und Zugang. HTTP 401: Zugang ungültig; 403: Scope fehlt; 409:
          Konflikt; 429: Limit.
        </p>
        <p>
          SMART/OAuth und produktive Anbieter benötigen separate Einrichtung. Es gibt keine aktive
          Anbieterpartnerschaft oder automatische Verbindung.
        </p>
      </section>
    </div>
  )
}
