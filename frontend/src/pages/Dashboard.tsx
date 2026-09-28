import { useEffect, useState, Suspense, lazy } from 'react'
import { Link } from 'react-router-dom'
import { defineAbilitiesFor } from '../abilities'
import { hasPermission } from '../rolePermissions'
import { api } from '../api'
import { useAuth } from '../auth'
import { auditActionClass, auditActionLabel, formatDateTime } from '../format'
import DemoPlayer from '../DemoPlayer'
import './Patient360.css'
import { ErrorPanel, Skeleton, Avatar, Icon } from '../ui'
import type {
  AuditEntry,
  DashboardAppointment,
  DashboardSummary,
  OpenDocument,
  TherapistAuditEntry,
} from '../types'

// Recharts kommt in einen eigenen Chunk: Der Chart lädt erst,
// wenn das Dashboard ihn braucht — nicht mit dem Initial-Bundle.
const AppointmentChart = lazy(() =>
  import('../components/AppointmentChart').then((m) => ({ default: m.AppointmentChart })),
)

function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 11) return 'Guten Morgen'
  if (hour < 18) return 'Guten Tag'
  return 'Guten Abend'
}

function isToday(value: string): boolean {
  const d = new Date(value)
  const now = new Date()
  return (
    d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  const ability = defineAbilitiesFor(user)
  const canGenerate = ability.can('generate', 'Document')
  const canCreatePatient = hasPermission(user, 'PATIENT_CREATE')
  const canReadAudit = hasPermission(user, 'AUDIT_READ')
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [appointments, setAppointments] = useState<DashboardAppointment[]>([])
  const [drafts, setDrafts] = useState<OpenDocument[]>([])
  const [recentActivity, setRecentActivity] = useState<(AuditEntry | TherapistAuditEntry)[]>([])
  const [activityError, setActivityError] = useState<string | null>(null)
  const [appointmentsError, setAppointmentsError] = useState<string | null>(null)
  const [draftsError, setDraftsError] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loadingSummary, setLoadingSummary] = useState(true)
  const [updatedAt, setUpdatedAt] = useState<string | null>(null)
  const [appHealth, setAppHealth] = useState<'up' | 'down' | 'unknown'>('unknown')
  const [apiVersion, setApiVersion] = useState<string | null>(null)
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
        setUpdatedAt(new Date().toISOString())
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoadingSummary(false))
  }

  const loadAll = () => {
    loadSummary()
    setAppointmentsError(null)
    setDraftsError(null)
    setActivityError(null)
    // Systemvertrauen: Actuator-Health ist ohne Login lesbar, API-Version nach Login.
    // Beides nur Anzeige — keine neuen Berechtigungen, kein Monitoring-Aufwand.
    fetch('/actuator/health')
      .then((r) => r.json() as Promise<{ status?: string }>)
      .then((j) => setAppHealth(j.status === 'UP' ? 'up' : 'down'))
      .catch(() => setAppHealth('unknown'))
    api
      .version()
      .then((v) => setApiVersion(`API ${v.version} · ${v.status}`))
      .catch(() => setApiVersion(null))
    api
      .dashboardAppointments(30)
      .then(setAppointments)
      .catch((e: Error) => setAppointmentsError(e.message))
    api
      .dashboardOpenDocuments()
      .then(setDrafts)
      .catch((e: Error) => setDraftsError(e.message))
    // Recent activity: myActivity für Fachrollen, Audit für AUDIT_READ
    if (canReadAudit) {
      api
        .audit(6)
        .then(setRecentActivity)
        .catch((e: Error) => setActivityError(e.message))
    } else {
      api
        .myActivity(6)
        .then(setRecentActivity)
        .catch((e: Error) => setActivityError(e.message))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }

  useEffect(loadAll, [canReadAudit])

  const todayCount = appointments.filter((a) => isToday(a.occursAt)).length
  const todayList = appointments.filter((a) => isToday(a.occursAt)).slice(0, 8)
  const weekCount = appointments.filter((a) => {
    const t = new Date(a.occursAt).getTime() - Date.now()
    return t >= -60_000 && t <= 7 * 24 * 3_600_000
  }).length
  const oldestDraftAt = drafts.length ? drafts.map((d) => d.createdAt).sort()[0] : null
  const dashboardLoading = loadingSummary && !summary
  const hasDashboardError = Boolean(error || appointmentsError || draftsError || activityError)
  const sources: { label: string; ok: boolean }[] = [
    { label: 'Praxisdaten', ok: !error },
    { label: 'Termine', ok: !appointmentsError },
    { label: 'KI-Entwürfe', ok: !draftsError },
    { label: 'Aktivitäten', ok: !activityError },
  ]
  const updatedLabel = updatedAt
    ? new Date(updatedAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
    : null

  return (
    <>
      <section className="dashboard-hero" aria-labelledby="dashboard-title">
        <div className="dashboard-hero-copy">
          <span className="eyebrow">
            <span className="pulse-dot" /> Praxisübersicht · Live
          </span>
          <h1 id="dashboard-title">
            {greeting()}
            {user ? `, ${user.displayName}` : ''}.
          </h1>
          <p>Alles Wesentliche für einen ruhigen, gut dokumentierten Praxistag.</p>
          <div className="dashboard-date">
            <Icon name="calendar" size={14} />
            {new Date().toLocaleDateString('de-DE', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
            {updatedLabel ? ` · Stand ${updatedLabel} Uhr` : ''}
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <button className="secondary" onClick={loadAll} disabled={dashboardLoading}>
              {dashboardLoading ? 'Wird aktualisiert …' : 'Aktualisieren'}
            </button>
          </div>
        </div>
        <div className="practice-pulse" aria-label="Praxisstatus">
          <div className="pulse-orbit" aria-hidden="true">
            <Icon name="sparkles" size={20} />
          </div>
          <div>
            <span className="eyebrow">Praxis-Puls</span>
            <strong>
              {todayCount === 0
                ? 'Bereit für den Tag'
                : `${todayCount} ${todayCount === 1 ? 'Termin' : 'Termine'} heute`}
            </strong>
            <span className="pulse-caption" aria-live="polite">
              {dashboardLoading
                ? 'Praxisdaten werden geladen …'
                : draftsError
                  ? 'KI-Status derzeit nicht verfügbar'
                  : drafts.length === 0
                    ? 'Keine offenen KI-Prüfungen'
                    : `${drafts.length} Entwürfe warten auf dich`}
            </span>
          </div>
          <span className="pulse-status">
            <span className="pulse-dot" /> {hasDashboardError ? 'Prüfen' : 'Stabil'}
          </span>
        </div>
      </section>
      {!dashboardLoading && !hasDashboardError && (
        <div
          className={
            drafts.length > 0
              ? 'p360-attention p360-attention-warn'
              : todayCount > 0
                ? 'p360-attention p360-attention-info'
                : 'p360-attention p360-attention-ok'
          }
          role="status"
        >
          <Icon name={drafts.length > 0 ? 'approval' : todayCount > 0 ? 'calendar' : 'check'} size={22} />
          <div style={{ flex: 1, minWidth: 220 }}>
            {drafts.length > 0 ? (
              <>
                <b>
                  {drafts.length} {drafts.length === 1 ? 'Entwurf wartet' : 'Entwürfe warten'} auf fachliche
                  Prüfung
                </b>
                <div className="muted">
                  Ältester Entwurf vom {oldestDraftAt ? formatDateTime(oldestDraftAt) : '–'} · Freigabe bleibt
                  beim Menschen.
                </div>
              </>
            ) : todayCount > 0 ? (
              <>
                <b>
                  {todayCount} {todayCount === 1 ? 'Termin' : 'Termine'} heute
                </b>
                <div className="muted">Dokumentation ist aktuell — der Tag kann kommen.</div>
              </>
            ) : (
              <>
                <b>Ruhiger Tag — keine offenen Aufgaben</b>
                <div className="muted">Keine Entwürfe zur Prüfung, keine Termine heute.</div>
              </>
            )}
          </div>
          {drafts.length > 0 ? (
            <Link className="link-btn" to="/documents">
              Jetzt prüfen →
            </Link>
          ) : (
            <Link className="link-btn" to="/appointments">
              Termine ansehen →
            </Link>
          )}
        </div>
      )}
      <div className="card" style={{ marginBottom: 16 }} aria-label="Systemstatus">
        <div className="patient-row">
          <b>
            <span className="dot" aria-hidden="true" />
            Systemstatus:{' '}
            {appHealth === 'down'
              ? 'Nicht verfügbar'
              : hasDashboardError
                ? 'Teilweise eingeschränkt'
                : 'Alle Systeme betriebsbereit'}
          </b>
          {updatedLabel && <span className="muted">Stand {updatedLabel} Uhr</span>}
        </div>
        <div className="row" style={{ marginTop: 8, gap: 16, flexWrap: 'wrap' }}>
          {sources.map((s) => (
            <span key={s.label} className="muted" style={{ fontSize: 13 }}>
              <span
                className="dot"
                aria-hidden="true"
                style={{ background: s.ok ? 'var(--success)' : 'var(--danger)' }}
              />{' '}
              {s.label}: {s.ok ? 'OK' : 'gestört'}
            </span>
          ))}
          <span className="muted" style={{ fontSize: 13 }}>
            <span
              className="dot"
              aria-hidden="true"
              style={{
                background:
                  appHealth === 'up'
                    ? 'var(--success)'
                    : appHealth === 'down'
                      ? 'var(--danger)'
                      : 'var(--warning)',
              }}
            />{' '}
            Anwendung: {appHealth === 'up' ? 'Operational' : appHealth === 'down' ? 'Unavailable' : 'Warning'}
          </span>
          <span className="muted" style={{ fontSize: 13 }}>
            <span
              className="dot"
              aria-hidden="true"
              style={{ background: error ? 'var(--danger)' : 'var(--success)' }}
            />{' '}
            Datenbank: {error ? 'Unavailable' : 'Operational (über API geprüft)'}
          </span>
          {apiVersion && (
            <span className="muted" style={{ fontSize: 13 }}>
              Systemversion: {apiVersion}
            </span>
          )}
          {updatedLabel && (
            <span className="muted" style={{ fontSize: 13 }}>
              Letzte erfolgreiche Aktualisierung: {updatedLabel} Uhr
            </span>
          )}
        </div>
      </div>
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
                <Link to="/patients">Patient anlegen oder suchen</Link> – Stammdaten und Termine verwalten.
              </li>
            )}
            {canGenerate && <li>Behandlungsnotizen erfassen und einen KI-Entwurf erstellen lassen.</li>}
            <li>
              <Link to="/documents">Offene Entwürfe prüfen</Link> – fachliche Freigabe bleibt immer beim
              Menschen.
            </li>
            <li>
              <Link to="/appointments">Termine im Blick behalten</Link> – Wochenübersicht und anstehende
              Besuche.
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
            <span className="muted" style={{ fontSize: 12 }}>
              in dieser Organisation
            </span>
            <span className="stat-link-hint">Ansehen →</span>
          </Link>
          <Link className="card stat" to="/appointments" aria-label="Zu den Terminen">
            <h3>
              <Icon name="calendar" />
              Termine heute
            </h3>
            <div className="value">{todayCount}</div>
            <span className="muted" style={{ fontSize: 12 }}>
              {weekCount} in den nächsten 7 Tagen
            </span>
            <span className="stat-link-hint">Ansehen →</span>
          </Link>
          <Link className="card stat" to="/documents" aria-label="Zu den Dokumentationsentwürfen">
            <h3>
              <Icon name="doc" />
              Dokumentationsentwürfe
            </h3>
            <div className="value">{summary.openDocuments}</div>
            <span className="muted" style={{ fontSize: 12 }}>
              {summary.openDocuments === 0
                ? 'nichts zu prüfen'
                : `ältester vom ${oldestDraftAt ? formatDateTime(oldestDraftAt) : '–'}`}
            </span>
            <span className="stat-link-hint">Prüfen →</span>
          </Link>
          <Link className="card stat" to="/documents" aria-label="Zu den ausstehenden Freigaben">
            <h3>
              <Icon name="approval" />
              Freigaben ausstehend
            </h3>
            <div className="value">{summary.pendingApprovals}</div>
            <span className="muted" style={{ fontSize: 12 }}>
              {summary.pendingApprovals === 0 ? 'alles freigegeben' : 'menschliche Prüfung nötig'}
            </span>
            <span className="stat-link-hint">Freigeben →</span>
          </Link>
        </div>
      )}
      {summary && (
        <p className="status-line" aria-live="polite">
          <span className="dot" aria-hidden="true" />
          AI-Status:{' '}
          {draftsError
            ? 'derzeit nicht verfügbar'
            : drafts.length === 0
              ? 'keine offenen Entwürfe'
              : `${drafts.length} ${drafts.length === 1 ? 'Entwurf' : 'Entwürfe'} in fachlicher Prüfung`}
          {updatedLabel ? ` · Stand ${updatedLabel} Uhr` : ''}
        </p>
      )}
      {summary && (
        <div className="row" aria-label="Wichtige Aktionen" style={{ marginBottom: 16, flexWrap: 'wrap' }}>
          {canCreatePatient && (
            <Link className="link-btn" to="/patients">
              <Icon name="plus" size={14} />
              Patient anlegen
            </Link>
          )}
          {canGenerate && drafts.length > 0 && (
            <Link className="link-btn" to="/documents">
              <Icon name="doc" size={14} />
              Entwürfe prüfen ({drafts.length})
            </Link>
          )}
          <Link className="link-btn" to="/appointments">
            <Icon name="calendar" size={14} />
            Alle Termine
          </Link>
        </div>
      )}

      <Suspense fallback={<Skeleton lines={3} label="Termine-Diagramm wird geladen" />}>
        <AppointmentChart appointments={appointments} />
      </Suspense>

      <div
        className="grid"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', marginTop: 16 }}
      >
        <div className="card">
          <b>
            <Icon name="audit" />
            Tagesablauf
          </b>
          <p className="muted" style={{ margin: '4px 0 8px' }}>
            Termine und offene Prüfungen für den Praxistag – farblich nach Dringlichkeit.
          </p>
          {appointmentsError && <ErrorPanel message={appointmentsError} onRetry={loadAll} />}
          {draftsError && <ErrorPanel message={draftsError} onRetry={loadAll} />}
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
                    <Link to={`/patients/${d.patientId}`}>{d.patientName}</Link>
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <div className="row" style={{ marginTop: 10 }}>
            <Link className="link-btn" to="/appointments">
              Alle Termine →
            </Link>
            {drafts.length > 0 && (
              <Link className="link-btn" to="/documents">
                Alle Entwürfe →
              </Link>
            )}
          </div>
        </div>
        <div className="card">
          <b>
            <Icon name="calendar" />
            Heute
          </b>
          {todayList.length === 0 && <p className="muted">Heute keine Termine.</p>}
          {todayList.length > 0 && (
            <div className="table-scroll">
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
                            {past ? 'Erledigt' : 'Offen'}
                          </span>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="row" style={{ marginTop: 10 }}>
            <Link className="link-btn" to="/appointments">
              Alle Termine
            </Link>
          </div>
        </div>
        <div className="card">
          <b>
            <Icon name="audit" />
            Aktuelle Aktivitäten
          </b>
          {activityError && <ErrorPanel message={activityError} onRetry={loadAll} />}
          {recentActivity.length === 0 && <p className="muted">Keine aktuellen Aktivitäten.</p>}
          {recentActivity.length > 0 && (
            <ul className="timeline">
              {recentActivity.map((entry, i) => {
                const isTherapist = 'patientRef' in entry
                const patientRef = isTherapist
                  ? entry.patientRef
                  : entry.patientId
                    ? `Patient #${entry.patientId}`
                    : null
                return (
                  <li key={isTherapist ? i : entry.id}>
                    <span className="timeline-time">{formatDateTime(entry.createdAt)}</span>
                    <div className="timeline-body">
                      <span className={`badge ${auditActionClass(entry.action)}`}>
                        {auditActionLabel(entry.action)}
                      </span>
                      <span>
                        <b>{entry.detail}</b>
                      </span>
                      {patientRef && <span className="muted">· {patientRef}</span>}
                      {!isTherapist && entry.actor && <span className="muted">· {entry.actor}</span>}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
          <div className="row" style={{ marginTop: 10 }}>
            <Link className="link-btn" to={canReadAudit ? '/audit' : '/activity'}>
              {canReadAudit ? 'Audit Log ansehen →' : 'Alle Aktivitäten →'}
            </Link>
          </div>
        </div>
      </div>
    </>
  )
}
