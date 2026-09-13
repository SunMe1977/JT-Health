import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { defineAbilitiesFor } from '../abilities'
import { api } from '../api'
import { useAuth } from '../auth'
import { auditActionClass, auditActionLabel, formatDateTime } from '../format'
import { ErrorPanel, Skeleton } from '../ui'
import type { AuditEntry, DashboardAppointment, DashboardSummary, OpenDocument } from '../types'

function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 11) return 'Guten Morgen'
  if (hour < 18) return 'Guten Tag'
  return 'Guten Abend'
}

function isToday(value: string): boolean {
  const d = new Date(value)
  const now = new Date()
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
}

export default function Dashboard() {
  const { user } = useAuth()
  const ability = defineAbilitiesFor(user)
  const canReadAudit = ability.can('read', 'Audit')
  const canGenerate = ability.can('generate', 'Document')
  const canCreatePatient = user != null && (user.role === 'ADMIN' || user.role === 'THERAPIST')
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [appointments, setAppointments] = useState<DashboardAppointment[]>([])
  const [drafts, setDrafts] = useState<OpenDocument[]>([])
  const [audit, setAudit] = useState<AuditEntry[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loadingSummary, setLoadingSummary] = useState(true)
  const [showOnboarding, setShowOnboarding] = useState(
    () => window.localStorage.getItem('jth-onboarding-dismissed') !== '1',
  )

  const loadSummary = () => {
    setLoadingSummary(true)
    api
      .dashboard()
      .then((s) => {
        setSummary(s)
        setError(null)
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoadingSummary(false))
  }

  useEffect(() => {
    loadSummary()
    api.dashboardAppointments(30).then(setAppointments).catch(() => undefined)
    api.dashboardOpenDocuments().then(setDrafts).catch(() => undefined)
    if (canReadAudit) {
      api.audit(8).then(setAudit).catch(() => undefined)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canReadAudit])

  const todayCount = appointments.filter((a) => isToday(a.occursAt)).length
  const todayList = appointments.filter((a) => isToday(a.occursAt)).slice(0, 8)

  return (
    <>
      <h2>Dashboard</h2>
      <p className="muted" style={{ marginTop: -8 }}>
        {greeting()}
        {user ? `, ${user.displayName}` : ''} – AI-gestützte Praxisorganisation und Dokumentation
      </p>
      {error && <ErrorPanel message={error} onRetry={loadSummary} />}
      {loadingSummary && !summary && <Skeleton lines={4} label="Kennzahlen werden geladen" />}
      {showOnboarding && (
        <div className="card onboarding">
          <div className="patient-row">
            <b>Erste Schritte in der Praxis</b>
            <button
              className="secondary"
              onClick={() => {
                window.localStorage.setItem('jth-onboarding-dismissed', '1')
                setShowOnboarding(false)
              }}
            >
              Ausblenden
            </button>
          </div>
          <ol>
            {canCreatePatient && (
              <li>
                <Link to="/patients">Patient anlegen oder suchen</Link> – Stammdaten und Termine
                verwalten.
              </li>
            )}
            {canGenerate && (
              <li>
                Behandlungsnotizen erfassen und einen KI-Entwurf erstellen lassen.
              </li>
            )}
            <li>
              <Link to="/documents">Offene Entwürfe prüfen</Link> – fachliche Freigabe bleibt immer
              beim Menschen.
            </li>
            <li>
              <Link to="/appointments">Termine im Blick behalten</Link> – Wochenübersicht und
              anstehende Besuche.
            </li>
          </ol>
        </div>
      )}
      {summary && (
        <div className="grid stats">
          <div className="card stat">
            <h3>Patienten</h3>
            <div className="value">{summary.patients}</div>
          </div>
          <div className="card stat">
            <h3>Termine heute</h3>
            <div className="value">{todayCount}</div>
          </div>
          <div className="card stat">
            <h3>Dokumentationsentwürfe</h3>
            <div className="value">{summary.openDocuments}</div>
          </div>
          <div className="card stat">
            <h3>Freigaben ausstehend</h3>
            <div className="value">{summary.pendingApprovals}</div>
          </div>
        </div>
      )}

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', marginTop: 16 }}>
        <div className="card">
          <b>Heute</b>
          {todayList.length === 0 && <p className="muted">Heute keine Termine.</p>}
          {todayList.length > 0 && (
            <table>
              <thead>
                <tr>
                  <th>Zeit</th>
                  <th>Patient</th>
                  <th>Termin</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {todayList.map((a) => {
                  const past = new Date(a.occursAt).getTime() < Date.now()
                  return (
                    <tr key={a.id}>
                      <td>
                        {new Date(a.occursAt).toLocaleTimeString('de-DE', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td>
                        <Link to={`/patients/${a.patientId}`}>{a.patientName}</Link>
                      </td>
                      <td className="muted">{a.reason ?? '–'}</td>
                      <td>
                        <span className={`badge ${past ? 'approved' : 'pending'}`}>
                          {past ? '✓' : 'Offen'}
                        </span>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
          <div className="row" style={{ marginTop: 10 }}>
            <Link className="link-btn" to="/appointments">
              Alle Termine
            </Link>
          </div>
        </div>
        <div className="card">
          <b>
            <span className="dot" aria-hidden="true" />
            AI Documentation
          </b>
          <p className="muted">
            {summary ? `${summary.openDocuments} Entwürfe warten auf fachliche Prüfung` : 'Entwürfe werden geladen …'}
          </p>
          {drafts.slice(0, 3).map((d) => (
            <div key={d.id} style={{ borderBottom: '1px solid var(--border)', padding: '8px 0' }}>
              <Link to={`/patients/${d.patientId}`}>
                <b>{d.patientName}</b>
              </Link>
              <div className="muted" style={{ fontSize: 12 }}>
                {d.aiProvider}/{d.aiModel}
              </div>
            </div>
          ))}
          <div className="row" style={{ marginTop: 10 }}>
            <Link className="link-btn" to="/documents">
              Entwürfe ansehen →
            </Link>
          </div>
        </div>
      </div>

      {canReadAudit && audit.length > 0 && (
        <>
          <h3 className="section-title">Letzte AI-Aktivitäten</h3>
          <table>
            <thead>
              <tr>
                <th>Zeitpunkt</th>
                <th>Wer</th>
                <th>Aktion</th>
                <th>Modell</th>
                <th>Prompt</th>
                <th>Patient</th>
              </tr>
            </thead>
            <tbody>
              {audit.map((entry) => (
                <tr key={entry.id}>
                  <td>{formatDateTime(entry.createdAt)}</td>
                  <td>{entry.actor}</td>
                  <td>
                    <span className={`badge ${auditActionClass(entry.action)}`}>{auditActionLabel(entry.action)}</span>
                  </td>
                  <td>{entry.model ?? '–'}</td>
                  <td>{entry.promptVersion ?? '–'}</td>
                  <td>{entry.patientName ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  )
}
