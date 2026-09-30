import { useEffect, useState, Suspense, lazy } from 'react'
import { Link } from 'react-router-dom'
import { defineAbilitiesFor } from '../abilities'
import { hasPermission } from '../rolePermissions'
import { api } from '../api'
import { useAuth } from '../auth'
import { auditActionClass, auditActionLabel, formatDateTime } from '../format'
import { t, useT, LOCALES, getLang } from '../i18n'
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
  if (hour < 11) return t('dash.greet.morning')
  if (hour < 18) return t('dash.greet.day')
  return t('dash.greet.evening')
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
  useT()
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
    fetch('/healthz', { cache: 'no-store' })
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
    { label: t('dash.sys.data'), ok: !error },
    { label: t('dash.sys.appointments'), ok: !appointmentsError },
    { label: t('dash.sys.drafts'), ok: !draftsError },
    { label: t('dash.sys.activity'), ok: !activityError },
  ]
  const updatedLabel = updatedAt
    ? new Date(updatedAt).toLocaleTimeString(LOCALES[getLang()], { hour: '2-digit', minute: '2-digit' })
    : null

  return (
    <>
      <section className="dashboard-hero" aria-labelledby="dashboard-title">
        <div className="dashboard-hero-copy">
          <span className="eyebrow">
            <span className="pulse-dot" /> {t('dash.eyebrow')}
          </span>
          <h1 id="dashboard-title">
            {t('dash.title', { greeting: greeting(), name: user ? user.displayName : '' })}
          </h1>
          <p>{t('dash.subtitle')}</p>
          <div className="dashboard-date">
            <Icon name="calendar" size={14} />
            {new Date().toLocaleDateString(LOCALES[getLang()], {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
            })}
            {updatedLabel ? ` · ${t('dash.updatedAt', { time: updatedLabel })}` : ''}
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <button className="secondary" onClick={loadAll} disabled={dashboardLoading}>
              {dashboardLoading ? t('dash.refreshing') : t('dash.refresh')}
            </button>
          </div>
        </div>
        <div className="practice-pulse" aria-label="Praxisstatus">
          <div className="pulse-orbit" aria-hidden="true">
            <Icon name="sparkles" size={20} />
          </div>
          <div>
            <span className="eyebrow">{t('dash.pulse')}</span>
            <strong>
              {todayCount === 0
                ? t('dash.ready')
                : todayCount === 1
                  ? t('dash.todayOne')
                  : t('dash.todayMany', { n: todayCount })}
            </strong>
            <span className="pulse-caption" aria-live="polite">
              {dashboardLoading
                ? t('dash.loading')
                : draftsError
                  ? t('dash.aiDown')
                  : drafts.length === 0
                    ? t('dash.noDrafts')
                    : t('dash.draftsOpen', { n: drafts.length })}
            </span>
          </div>
          <span className="pulse-status">
            <span className="pulse-dot" /> {hasDashboardError ? t('dash.check') : t('dash.stable')}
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
                  {drafts.length === 1 ? t('dash.att.draftsOne') : t('dash.att.drafts', { n: drafts.length })}
                </b>
                <div className="muted">
                  {t('dash.att.human')}{' '}
                  {t('dash.att.newest', { when: oldestDraftAt ? formatDateTime(oldestDraftAt) : '–' })}
                </div>
              </>
            ) : todayCount > 0 ? (
              <>
                <b>
                  {todayCount === 1 ? t('dash.att.todayOne') : t('dash.att.todayMany', { n: todayCount })}
                </b>
                <div className="muted">{t('dash.att.dayOk')}</div>
              </>
            ) : (
              <>
                <b>{t('dash.att.calm')}</b>
                <div className="muted">{t('dash.att.calmSub')}</div>
              </>
            )}
          </div>
          {drafts.length > 0 ? (
            <Link className="link-btn" to="/documents">
              {t('dash.att.reviewNow')}
            </Link>
          ) : (
            <Link className="link-btn" to="/appointments">
              {t('dash.att.viewDay')}
            </Link>
          )}
        </div>
      )}
      <div className="card" style={{ marginBottom: 16 }} aria-label={t('dash.sys.title')}>
        <div className="patient-row">
          <b>
            <span className="dot" aria-hidden="true" />
            {t('dash.sys.title')}:{' '}
            {appHealth === 'down'
              ? t('dash.sys.down')
              : hasDashboardError
                ? t('dash.sys.degraded')
                : t('dash.sys.ok')}
          </b>
          {updatedLabel && <span className="muted">{t('dash.updatedAt', { time: updatedLabel })}</span>}
        </div>
        <div className="row" style={{ marginTop: 8, gap: 16, flexWrap: 'wrap' }}>
          {sources.map((s) => (
            <span key={s.label} className="muted" style={{ fontSize: 13 }}>
              <span
                className="dot"
                aria-hidden="true"
                style={{ background: s.ok ? 'var(--success)' : 'var(--danger)' }}
              />{' '}
              {s.label}: {s.ok ? t('dash.sys.okShort') : t('dash.sys.broken')}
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
            {t('dash.sys.app')}:{' '}
            {appHealth === 'up' ? 'Operational' : appHealth === 'down' ? 'Unavailable' : 'Warning'}
          </span>
          <span className="muted" style={{ fontSize: 13 }}>
            <span
              className="dot"
              aria-hidden="true"
              style={{ background: error ? 'var(--danger)' : 'var(--success)' }}
            />{' '}
            {t('dash.sys.db')}: {error ? 'Unavailable' : t('dash.sys.dbOk')}
          </span>
          {apiVersion && (
            <span className="muted" style={{ fontSize: 13 }}>
              {t('dash.sys.version')}: {apiVersion}
            </span>
          )}
          {updatedLabel && (
            <span className="muted" style={{ fontSize: 13 }}>
              {t('dash.sys.lastSync')}: {updatedLabel}
            </span>
          )}
        </div>
      </div>
      {error && <ErrorPanel message={error} onRetry={loadSummary} />}
      {loadingSummary && !summary && <Skeleton lines={4} label={t('dash.loading')} />}
      {canGenerate && <DemoPlayer />}
      {showOnboarding && (
        <div className="card onboarding">
          <div className="patient-row">
            <b>
              <Icon name="sparkles" />
              {t('dash.onboarding.title')}
            </b>
            <button
              className="secondary"
              onClick={() => {
                window.localStorage.setItem('jth-onboarding-dismissed', '1')
                setShowOnboarding(false)
              }}
            >
              {t('dash.onboarding.hide')}
            </button>
          </div>
          <ol>
            {canCreatePatient && (
              <li>
                <Link to="/patients">{t('dash.onboarding.s1')}</Link> – {t('dash.onboarding.s1b')}
              </li>
            )}
            {canGenerate && <li>{t('dash.onboarding.s2')}</li>}
            <li>
              <Link to="/documents">{t('dash.onboarding.s3')}</Link> – {t('dash.onboarding.s3b')}
            </li>
            <li>
              <Link to="/appointments">{t('dash.onboarding.s4')}</Link> – {t('dash.onboarding.s4b')}
            </li>
          </ol>
        </div>
      )}
      {summary && (
        <div className="grid stats">
          <Link className="card stat" to="/patients" aria-label="Zu den Patienten">
            <h3>
              <Icon name="users" />
              {t('dash.stat.patients')}
            </h3>
            <div className="value">{summary.patients}</div>
            <span className="muted" style={{ fontSize: 12 }}>
              {t('dash.kpi.org')}
            </span>
            <span className="stat-link-hint">{t('dash.view')}</span>
          </Link>
          <Link className="card stat" to="/appointments" aria-label="Zu den Terminen">
            <h3>
              <Icon name="calendar" />
              {t('dash.stat.today')}
            </h3>
            <div className="value">{todayCount}</div>
            <span className="muted" style={{ fontSize: 12 }}>
              {t('dash.kpi.week', { n: weekCount })}
            </span>
            <span className="stat-link-hint">{t('dash.view')}</span>
          </Link>
          <Link className="card stat" to="/documents" aria-label="Zu den Dokumentationsentwürfen">
            <h3>
              <Icon name="doc" />
              {t('dash.stat.drafts')}
            </h3>
            <div className="value">{summary.openDocuments}</div>
            <span className="muted" style={{ fontSize: 12 }}>
              {summary.openDocuments === 0
                ? t('dash.kpi.noneToReview')
                : t('dash.kpi.oldest', { when: oldestDraftAt ? formatDateTime(oldestDraftAt) : '–' })}
            </span>
            <span className="stat-link-hint">{t('dash.review')}</span>
          </Link>
          <Link className="card stat" to="/documents" aria-label="Zu den ausstehenden Freigaben">
            <h3>
              <Icon name="approval" />
              {t('dash.stat.approvals')}
            </h3>
            <div className="value">{summary.pendingApprovals}</div>
            <span className="muted" style={{ fontSize: 12 }}>
              {summary.pendingApprovals === 0 ? t('dash.kpi.allApproved') : t('dash.kpi.humanNeeded')}
            </span>
            <span className="stat-link-hint">{t('dash.approve')}</span>
          </Link>
        </div>
      )}
      {summary && (
        <p className="status-line" aria-live="polite">
          <span className="dot" aria-hidden="true" />
          {t('dash.aiStatus')}{' '}
          {draftsError
            ? t('dash.aiDown')
            : drafts.length === 0
              ? t('dash.aiNone')
              : drafts.length === 1
                ? t('dash.aiOne')
                : t('dash.aiMany', { n: drafts.length })}
          {updatedLabel ? ` · ${t('dash.updatedAt', { time: updatedLabel })}` : ''}
        </p>
      )}
      {summary && (
        <div className="row" aria-label="Wichtige Aktionen" style={{ marginBottom: 16, flexWrap: 'wrap' }}>
          {canCreatePatient && (
            <Link className="link-btn" to="/patients">
              <Icon name="plus" size={14} />
              {t('dash.actions.newPatient')}
            </Link>
          )}
          {canGenerate && drafts.length > 0 && (
            <Link className="link-btn" to="/documents">
              <Icon name="doc" size={14} />
              {t('dash.actions.review', { n: drafts.length })}
            </Link>
          )}
          <Link className="link-btn" to="/appointments">
            <Icon name="calendar" size={14} />
            {t('dash.actions.appointments')}
          </Link>
        </div>
      )}

      <Suspense fallback={<Skeleton lines={3} label={t('dash.chartLoading')} />}>
        <AppointmentChart appointments={appointments} />
      </Suspense>

      <div
        className="grid"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', marginTop: 16 }}
      >
        <div className="card">
          <b>
            <Icon name="audit" />
            {t('dash.day.title')}
          </b>
          <p className="muted" style={{ margin: '4px 0 8px' }}>
            {t('dash.day.subtitle')}
          </p>
          {appointmentsError && <ErrorPanel message={appointmentsError} onRetry={loadAll} />}
          {draftsError && <ErrorPanel message={draftsError} onRetry={loadAll} />}
          {todayList.length === 0 && drafts.length === 0 && <p className="muted">{t('dash.day.calm')}</p>}
          <ul className="timeline">
            {todayList
              .slice()
              .sort((a, b) => new Date(a.occursAt).getTime() - new Date(b.occursAt).getTime())
              .map((a) => {
                const past = new Date(a.occursAt).getTime() < Date.now()
                return (
                  <li key={`t-${a.id}`}>
                    <span className="timeline-time">
                      {new Date(a.occursAt).toLocaleTimeString(LOCALES[getLang()], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                    <div className="timeline-body">
                      <span className={`badge ${past ? 'approved' : 'pending'}`}>
                        {past ? t('dash.day.done') : t('dash.day.upcoming')}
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
                <span className="timeline-time">{t('dash.day.review')}</span>
                <div className="timeline-body">
                  <span className="badge pending">{t('dash.day.pending')}</span>
                  <span>
                    <Link to={`/patients/${d.patientId}`}>{d.patientName}</Link>
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <div className="row" style={{ marginTop: 10 }}>
            <Link className="link-btn" to="/appointments">
              {t('dash.day.allAppointments')}
            </Link>
            {drafts.length > 0 && (
              <Link className="link-btn" to="/documents">
                {t('dash.day.allDrafts')}
              </Link>
            )}
          </div>
        </div>
        <div className="card">
          <b>
            <Icon name="calendar" />
            {t('dash.today.title')}
          </b>
          {todayList.length === 0 && <p className="muted">{t('dash.today.none')}</p>}
          {todayList.length > 0 && (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>{t('dash.today.time')}</th>
                    <th>{t('dash.today.patient')}</th>
                    <th>{t('dash.today.reason')}</th>
                    <th>{t('dash.today.status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {todayList.map((a) => {
                    const past = new Date(a.occursAt).getTime() < Date.now()
                    return (
                      <tr key={a.id}>
                        <td>
                          {new Date(a.occursAt).toLocaleTimeString(LOCALES[getLang()], {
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
                            {past ? t('dash.day.done') : t('dash.today.open')}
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
              {t('dash.actions.appointments')}
            </Link>
          </div>
        </div>
        <div className="card">
          <b>
            <Icon name="audit" />
            {t('dash.activity.title')}
          </b>
          {activityError && <ErrorPanel message={activityError} onRetry={loadAll} />}
          {recentActivity.length === 0 && <p className="muted">{t('dash.activity.none')}</p>}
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
              {canReadAudit ? t('dash.activity.audit') : t('dash.activity.all')}
            </Link>
          </div>
        </div>
      </div>
    </>
  )
}
