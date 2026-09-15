import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { defineAbilitiesFor } from '../abilities'
import { api } from '../api'
import { useAuth } from '../auth'
import { auditActionClass, auditActionLabel, formatDateTime } from '../format'
import { ErrorPanel, Skeleton, Avatar, Icon } from '../ui'
import DemoPlayer from '../DemoPlayer'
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
  const [appointmentsError, setAppointmentsError] = useState<string | null>(null)
  const [draftsError, setDraftsError] = useState<string | null>(null)
  const [auditError, setAuditError] = useState<string | null>(null)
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
    api
      .dashboardAppointments(30)
      .then(setAppointments)
      .catch((e: Error) => setAppointmentsError(e.message))
    api
      .dashboardOpenDocuments()
      .then(setDrafts)
      .catch((e: Error) => setDraftsError(e.message))
    if (canReadAudit) {
      api.audit(8).then(setAudit).catch((e: Error) => setAuditError(e.message))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canReadAudit])

  const todayCount = appointments.filter((a) => isToday(a.occursAt)).length
  const todayList = appointments.filter((a) => isToday(a.occursAt)).slice(0, 8)
  const aiPairs = Array.from(new Set(drafts.map((d) => `${d.aiProvider}/${d.aiModel}`))).sort()

  return (
    <>
      <section className="dashboard-hero" aria-labelledby="dashboard-title">
        <div className="dashboard-hero-copy">
          <span className="eyebrow"><span className="pulse-dot" /> Praxisübersicht · Live</span>
          <h1 id="dashboard-title">{greeting()}{user ? `, ${user.displayName}` : ''}.</h1>
          <p>Alles Wesentliche für einen ruhigen, gut dokumentierten Praxistag.</p>
          <div className="dashboard-date">
            <Icon name="calendar" size={14} />
            {new Date().toLocaleDateString('de-DE', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
          </div>
        </div>
        <div className="practice-pulse" aria-label="Praxisstatus">
          <div className="pulse-orbit" aria-hidden="true"><Icon name="sparkles" size={20} /></div>
          <div>
            <span className="eyebrow">Praxis-Puls</span>
            <strong>{todayCount === 0 ? 'Bereit für den Tag' : `${todayCount} ${todayCount === 1 ? 'Termin' : 'Termine'} heute`}</strong>
            <span className="pulse-caption">
              {drafts.length === 0 ? 'Keine offenen KI-Prüfungen' : `${drafts.length} Entwürfe warten auf dich`}
            </span>
          </div>
          <span className="pulse-status"><span className="pulse-dot" /> Stabil</span>
        </div>
      </section>
      {error && <ErrorPanel message={error} onRetry={loadSummary} />}
      {loadingSummary && !summary && <Skeleton lines={4} label="Kennzahlen werden geladen" />}
      {canGenerate && <DemoPlayer />}
      {showOnboarding && (
        <div className="card onboarding">
          <div className="patient-row">
            <b>
              <Icon name="sparkles" />
              Erste Schritte in der Praxis
            </b>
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
          <Link className="card stat" to="/patients" aria-label="Zu den Patienten">
            <h3>
              <Icon name="users" />
              Patienten
            </h3>
            <div className="value">{summary.patients}</div>
            <span className="stat-link-hint">Ansehen →</span>
          </Link>
          <Link className="card stat" to="/appointments" aria-label="Zu den Terminen">
            <h3>
              <Icon name="calendar" />
              Termine heute
            </h3>
            <div className="value">{todayCount}</div>
            <span className="stat-link-hint">Ansehen →</span>
          </Link>
          <Link className="card stat" to="/documents" aria-label="Zu den Dokumentationsentwürfen">
            <h3>
              <Icon name="doc" />
              Dokumentationsentwürfe
            </h3>
            <div className="value">{summary.openDocuments}</div>
            <span className="stat-link-hint">Prüfen →</span>
          </Link>
          <Link className="card stat" to="/documents" aria-label="Zu den ausstehenden Freigaben">
            <h3>
              <Icon name="approval" />
              Freigaben ausstehend
            </h3>
            <div className="value">{summary.pendingApprovals}</div>
            <span className="stat-link-hint">Freigeben →</span>
          </Link>
        </div>
      )}
      {summary && (
        <p className="status-line">
          <span className="dot" aria-hidden="true" />
          AI-Status:{' '}
          {drafts.length === 0
            ? 'keine offenen Entwürfe'
            : `${aiPairs.join(' · ')} · ${drafts.length} ${drafts.length === 1 ? 'Entwurf' : 'Entwürfe'} in fachlicher Prüfung`}
        </p>
      )}

      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', marginTop: 16 }}>
        <div className="card">
          <b>
            <Icon name="audit" />
            Tagesablauf
          </b>
          <p className="muted" style={{ margin: '4px 0 8px' }}>
            Termine und offene Prüfungen für den Praxistag – farblich nach Dringlichkeit.
          </p>
          {appointmentsError && <ErrorPanel message={appointmentsError} />}
          {todayList.length === 0 && drafts.length === 0 && (
            <p className="muted">Ruhiger Tag: weder Termine noch offene Entwürfe.</p>
          )}
          <ul className="timeline">
            {todayList
              .slice()
              .sort((a, b) => new Date(a.occursAt).getTime() - new Date(b.occursAt).getTime())
              .map((a) => {
                const past = new Date(a.occursAt).getTime() < Date.now()
                return (
                  <li key={`t-${a.id}`}>
                    <span className="timeline-time">
                      {new Date(a.occursAt).toLocaleTimeString('de-DE', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <div className="timeline-body">
                      <span className={`badge ${past ? 'approved' : 'pending'}`}>
                        {past ? 'Erledigt' : 'Anstehend'}
                      </span>
                      <span>
                        <Link to={`/patients/${a.patientId}`}>{a.patientName}</Link>
                        {a.reason ? ` · ${a.reason}` : ''}
                      </span>
                    </div>
                  </li>
                )
              })}
            {drafts.slice(0, 5).map((d) => (
              <li key={`d-${d.id}`}>
                <span className="timeline-time">Prüfung</span>
                <div className="timeline-body">
                  <span className="badge pending">Freigabe offen</span>
                  <span>
                    <Link to={`/patients/${d.patientId}`}>{d.patientName}</Link> · {d.aiProvider}/
                    {d.aiModel}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="card">
          <b>
            <Icon name="calendar" />
            Heute
          </b>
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
                        <Link to={'/patients/' + a.patientId}>
                          <span className="avatar-row">
                            <Avatar name={a.patientName} size={28} />
                            {a.patientName}
                          </span>
                        </Link>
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
            <Icon name="sparkles" />
            AI Documentation
          </b>
          {draftsError && <ErrorPanel message={draftsError} />}
          <p className="muted">
            {summary ? `${summary.openDocuments} Entwürfe warten auf fachliche Prüfung` : 'Entwürfe werden geladen …'}
          </p>
          {drafts.slice(0, 3).map((d) => (
            <div key={d.id} style={{ borderBottom: '1px solid var(--border)', padding: '8px 0' }}>
              <Link to={`/patients/${d.patientId}`}>
                <span className="avatar-row">
                  <Avatar name={d.patientName} size={28} />
                  <b>{d.patientName}</b>
                </span>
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

      {canReadAudit && auditError && <ErrorPanel message={auditError} />}
      {canReadAudit && audit.length > 0 && (
        <>
          <h3 className="section-title">Letzte AI-Aktivitäten</h3>
          <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Zeitpunkt</th>
                <th>Wer</th>
                <th>Aktion</th>
                <th>Modell</th>
                <th>Prompt</th>
                <th>Patient-ID</th>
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
                  <td>{entry.patientId ? `Patient #${entry.patientId}` : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}
    </>
  )
}
