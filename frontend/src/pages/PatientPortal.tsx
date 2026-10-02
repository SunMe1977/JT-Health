import { useEffect, useState } from 'react'
import { portalRequest } from '../integrationApi'
import type { Report } from '../integrationApi'
import './integrations.css'
import PortalPdfUpload from './PortalPdfUpload'
import PortalAiConsent from './PortalAiConsent'

type Overview = {
  patient: { first_name: string; last_name: string }
  reports: Report[]
  professionals: { id: number; display_name: string }[]
  grants: { user_id: number; expires_at: string }[]
}
type Preview = { patientName: string; sourceHash: string; documents: string[]; notice: string }
export default function PatientPortal() {
  const [invitation, setInvitation] = useState('')
  const [token, setToken] = useState('')
  const [overview, setOverview] = useState<Overview | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [source, setSource] = useState('TEXT_UPLOAD')
  const [summary, setSummary] = useState('')
  const [bundle, setBundle] = useState<unknown>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [confirmed, setConfirmed] = useState(false)
  const clear = () => {
    setToken('')
    setOverview(null)
    setContent('')
    setTitle('')
    setSummary('')
    setBundle(null)
    setPreview(null)
    setConfirmed(false)
  }
  useEffect(() => {
    if (!token) return
    const timer = setTimeout(() => {
      clear()
      setError('Die Sitzung ist abgelaufen. Bitte eine neue Einladung in der Praxis anfordern.')
    }, 3600000)
    return () => clearTimeout(timer)
  }, [token])
  const run = async (work: () => Promise<void>) => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Anfrage fehlgeschlagen')
    } finally {
      setBusy(false)
    }
  }
  const reload = async () => setOverview(await portalRequest<Overview>('', token))
  return (
    <main className="patient-portal">
      <div className="integration-studio">
        <header>
          <p>JT Health · Patientenportal</p>
          <h1>Meine Unterlagen</h1>
          <p>
            Eigene Berichte und Angaben verwalten. Sie entscheiden, welche behandelnde Person darauf zugreifen
            darf.
          </p>
        </header>
        {error && (
          <div className="card" role="alert">
            {error}
          </div>
        )}
        {!token ? (
          <form
            className="card"
            onSubmit={(e) => {
              e.preventDefault()
              void run(async () => {
                const session = await portalRequest<{ token: string }>('/activate', '', 'POST', {
                  invitation,
                })
                setInvitation('')
                setToken(session.token)
                setOverview(await portalRequest<Overview>('', session.token))
              })
            }}
          >
            <h2>Einladung einlösen</h2>
            <p>
              Den einmaligen Code erhalten Sie persönlich von Ihrer Praxis. Er gilt 15 Minuten. Keine
              Zugangsdaten in der Adresse eingeben oder weiterleiten.
            </p>
            <label>
              Einladungscode
              <input
                required
                type="password"
                autoComplete="off"
                value={invitation}
                onChange={(e) => setInvitation(e.target.value)}
              />
            </label>
            <button disabled={busy}>Portal öffnen</button>
          </form>
        ) : (
          <>
            <section className="card">
              <h2>
                {overview?.patient.first_name} {overview?.patient.last_name}
              </h2>
              <p>
                Ihre Sitzung endet nach einer Stunde oder beim Schließen bzw. Neuladen dieser Seite. Es werden
                keine Zugangsdaten im Browser gespeichert.
              </p>
              <div className="integration-buttons">
                <button disabled={busy} onClick={() => void run(reload)}>
                  Aktualisieren
                </button>
                <button
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      try {
                        await portalRequest('/logout', token, 'POST')
                      } finally {
                        clear()
                      }
                    })
                  }
                >
                  Abmelden
                </button>
              </div>
            </section>
            <section className="card">
              <h2>Bericht oder Aufnahmebogen</h2>
              <p>
                Unterstützt werden UTF-8-Textdateien bis 50 KB und direkte Texteingaben. PDF-Dateien können
                unten lokal ausgelesen werden. Keine automatische Diagnose.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  void run(async () => {
                    await portalRequest('/reports', token, 'POST', { title, content, source })
                    setTitle('')
                    setContent('')
                    await reload()
                  })
                }}
              >
                <label>
                  Art
                  <select value={source} onChange={(e) => setSource(e.target.value)}>
                    <option value="TEXT_UPLOAD">Eigener Bericht</option>
                    <option value="INTAKE">Aufnahmebogen / Anliegen</option>
                  </select>
                </label>
                <label>
                  Textdatei auswählen
                  <input
                    type="file"
                    accept=".txt,text/plain"
                    onChange={(e) => {
                      const file = e.target.files?.[0]
                      if (!file) return
                      void run(async () => {
                        if (file.size > 50000 || !file.name.toLowerCase().endsWith('.txt'))
                          throw new Error('Bitte eine TXT-Datei bis 50 KB auswählen.')
                        const text = new TextDecoder('utf-8', { fatal: true }).decode(
                          await file.arrayBuffer(),
                        )
                        setTitle(file.name.slice(0, 150))
                        setContent(text)
                        setSource('TEXT_UPLOAD')
                      })
                      e.target.value = ''
                    }}
                  />
                </label>
                <label>
                  Titel
                  <input required maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} />
                </label>
                <label>
                  Text
                  <textarea
                    required
                    rows={8}
                    maxLength={50000}
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder="Anliegen, bisherige Unterlagen und Fragen an Ihre behandelnde Person"
                  />
                </label>
                <button disabled={busy}>Unterlage speichern</button>
              </form>
            </section>
            <section className="card">
              <h2>Gespeicherte Unterlagen</h2>
              {!overview?.reports.length && <p>Noch keine Unterlagen gespeichert.</p>}
              {overview?.reports.map((r) => (
                <article className="integration-operation" key={r.id}>
                  <h3>{r.title}</h3>
                  <small>
                    {r.source} · {new Date(r.createdAt).toLocaleString()}
                  </small>
                  <details>
                    <summary>Originaltext anzeigen</summary>
                    <pre>{r.content}</pre>
                  </details>
                  <div className="integration-buttons">
                    {r.source === 'PDF_OCR' && (
                      <button
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            const response = await fetch(`/api/v1/patient-portal/reports/${r.id}/original`, {
                              credentials: 'omit',
                              cache: 'no-store',
                              headers: { Authorization: `Bearer ${token}` },
                              signal: AbortSignal.timeout(20000),
                            })
                            if (!response.ok) throw new Error('Original konnte nicht geladen werden')
                            const url = URL.createObjectURL(await response.blob())
                            const link = document.createElement('a')
                            link.href = url
                            link.download = 'original.pdf'
                            link.click()
                            setTimeout(() => URL.revokeObjectURL(url), 1000)
                          })
                        }
                      >
                        Original-PDF herunterladen
                      </button>
                    )}
                    <button
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          const s = await portalRequest<{
                            excerpt: string
                            notice: string
                            sourceTitle: string
                            truncated: boolean
                          }>(`/reports/${r.id}/summary`, token)
                          setSummary(
                            `${s.sourceTitle}\n${s.notice}\n\n${s.excerpt}${s.truncated ? '\n[Auszug gekürzt]' : ''}`,
                          )
                        })
                      }
                    >
                      Quellenauszug erstellen
                    </button>
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (window.confirm('Diese eigene Unterlage dauerhaft löschen?'))
                          void run(async () => {
                            await portalRequest(`/reports/${r.id}`, token, 'DELETE')
                            setSummary('')
                            await reload()
                          })
                      }}
                    >
                      Löschen
                    </button>
                  </div>
                </article>
              ))}
              {summary && (
                <aside>
                  <h3>Entwurf zur fachlichen Prüfung</h3>
                  <pre>{summary}</pre>
                </aside>
              )}
            </section>
            <PortalPdfUpload token={token} onSaved={reload} />
            <PortalAiConsent token={token} />
            <section className="card">
              <h2>Freigaben für Behandelnde</h2>
              <p>
                Die Freigabe gilt für Ihre hier gespeicherten Unterlagen und läuft nach 30 Tagen ab. Ein
                Widerruf verhindert weitere Abrufe. Bereits übernommene Kopien werden dadurch nicht
                rückwirkend gelöscht.
              </p>
              {overview?.professionals.map((person) => {
                const grant = overview.grants.find((g) => g.user_id === person.id)
                return (
                  <article className="integration-operation" key={person.id}>
                    <strong>{person.display_name}</strong>
                    <p>
                      {grant
                        ? `Freigegeben bis ${new Date(grant.expires_at).toLocaleString()}`
                        : 'Kein Zugriff'}
                    </p>
                    <button
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await portalRequest(`/grants/${person.id}`, token, 'PUT', { allow: !grant })
                          await reload()
                        })
                      }
                    >
                      {grant ? 'Freigabe widerrufen' : 'Unterlagen freigeben'}
                    </button>
                  </article>
                )
              })}
            </section>
            <section className="card">
              <h2>FHIR-Unterlagen importieren</h2>
              <p>
                FHIR R4 Collection mit genau einem Patienten und eingebetteten Textdokumenten. Die Zuordnung
                wird nicht automatisch anhand des Namens vorgenommen.
              </p>
              <label>
                FHIR-JSON auswählen
                <input
                  type="file"
                  accept=".json,application/json,application/fhir+json"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    if (!file) return
                    setBundle(null)
                    setPreview(null)
                    setConfirmed(false)
                    void run(async () => {
                      if (file.size > 200000) throw new Error('Maximal 200 KB.')
                      const value: unknown = JSON.parse(await file.text())
                      const p = await portalRequest<Preview>('/fhir/preview', token, 'POST', {
                        bundle: value,
                      })
                      setBundle(value)
                      setPreview(p)
                    })
                    e.target.value = ''
                  }}
                />
              </label>
              {preview && (
                <>
                  <h3>Patient im Original: {preview.patientName}</h3>
                  <p>
                    {preview.documents.length} Textdokumente. {preview.notice}
                  </p>
                  {preview.documents.map((d, i) => (
                    <details key={i}>
                      <summary>Dokument {i + 1} prüfen</summary>
                      <pre>{d}</pre>
                    </details>
                  ))}
                  <label className="integration-check">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(e) => setConfirmed(e.target.checked)}
                    />
                    Ich habe geprüft, dass diese Unterlagen zu mir gehören.
                  </label>
                  <button
                    disabled={busy || !confirmed}
                    onClick={() =>
                      void run(async () => {
                        await portalRequest('/fhir/import', token, 'POST', {
                          bundle,
                          confirmedOwnRecords: confirmed,
                        })
                        setBundle(null)
                        setPreview(null)
                        setConfirmed(false)
                        await reload()
                      })
                    }
                  >
                    Als ungeprüfte Unterlage importieren
                  </button>
                </>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  )
}
