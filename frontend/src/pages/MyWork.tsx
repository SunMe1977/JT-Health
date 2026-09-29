import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { hasPermission } from '../rolePermissions'
import { formatDateTime } from '../format'
import {
  completedFromActivity,
  completedFromAudit,
  filterTasks,
  kindLabel,
  sortTasks,
  splitMine,
  stageLabel,
  tasksFromAppointments,
  tasksFromAudit,
  tasksFromOpenDocuments,
  type CompletedItem,
  type StageIndex,
  type TaskKind,
  type TaskPriority,
  type WorkTask,
} from '../workflow'
import { Avatar, EmptyState, ErrorPanel, Icon, Skeleton } from '../ui'
import { t, useT } from '../i18n'
import { VoiceInput } from '../components/VoiceInput'
import type { AdminUser, AuditEntry, DashboardAppointment, OpenDocument, TherapistAuditEntry } from '../types'
import './AdminControlCenter.css'

/**
 * My Work — the operational workflow layer of JT Health.
 *
 * No separate task entity exists on purpose: tasks are live projections of
 * existing business objects (appointments, open AI drafts, communications,
 * approvals, rejections, fallbacks). Acting happens where it always did
 * (patient workspace, documents, appointments) — completing that work removes
 * the task on the next load. All visibility follows the existing permission
 * model; the backend re-enforces every action.
 */

type TabId = 'mine' | 'team' | 'done'

async function fetchAuditAction(action: string, cap: number): Promise<AuditEntry[]> {
  const out: AuditEntry[] = []
  let page = 0
  for (;;) {
    const r = await api.auditPage(page, 200, '', action)
    out.push(...r.content)
    if (out.length >= r.totalElements || out.length >= cap) break
    if (page + 1 >= r.totalPages) break
    page += 1
  }
  return out.slice(0, cap)
}

const DOC_AUDIT_ACTIONS = [
  'AI_DOCUMENT_GENERATED',
  'DOCUMENT_APPROVED',
  'DOCUMENT_REJECTED',
  'AI_FALLBACK_USED',
  'COMMUNICATION_GENERATED',
  'COMMUNICATION_SENT',
]

export default function MyWork() {
  const { user } = useAuth()
  useT()
  const username = user?.username ?? ''
  const [tab, setTab] = useState<TabId>('mine')

  const canReadAppts = hasPermission(user, 'APPOINTMENT_READ')
  const canReadDocs = hasPermission(user, 'DOCUMENT_READ')
  const canDecide =
    hasPermission(user, 'DOCUMENT_APPROVE') ||
    hasPermission(user, 'DOCUMENT_REJECT') ||
    hasPermission(user, 'COMMUNICATION_CREATE')
  const canSeeTeam = hasPermission(user, 'AUDIT_READ')

  const [appts, setAppts] = useState<DashboardAppointment[]>([])
  const [docs, setDocs] = useState<OpenDocument[]>([])
  const [auditEvents, setAuditEvents] = useState<AuditEntry[]>([])
  const [activity, setActivity] = useState<TherapistAuditEntry[]>([])
  const [users, setUsers] = useState<AdminUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [q, setQ] = useState('')
  const [fKind, setFKind] = useState<'ALL' | TaskKind>('ALL')
  const [fStage, setFStage] = useState<'ALL' | StageIndex>('ALL')
  const [fPriority, setFPriority] = useState<'ALL' | TaskPriority>('ALL')
  const [overdueOnly, setOverdueOnly] = useState(false)

  const nowIso = useMemo(() => new Date().toISOString(), [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    ;(async () => {
      try {
        const jobs: Promise<unknown>[] = []
        if (canReadAppts)
          jobs.push(
            api
              .dashboardAppointments(30)
              .then(setAppts)
              .catch(() => undefined),
          )
        if (canReadDocs)
          jobs.push(
            api
              .dashboardOpenDocuments()
              .then(setDocs)
              .catch(() => undefined),
          )
        if (canSeeTeam) {
          jobs.push(
            Promise.all(
              DOC_AUDIT_ACTIONS.map((a) => fetchAuditAction(a, 200).catch(() => [] as AuditEntry[])),
            ).then((parts) => {
              if (!cancelled) setAuditEvents(parts.flat())
            }),
          )
          jobs.push(
            api
              .adminUsers()
              .then(setUsers)
              .catch(() => undefined),
          )
        } else {
          jobs.push(
            api
              .myActivity(50)
              .then(setActivity)
              .catch(() => undefined),
          )
        }
        await Promise.all(jobs)
        if (!cancelled) setError(null)
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Work queue failed to load')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const displayName = (name: string | null) =>
    name == null ? 'Praxis-Pool' : (users.find((u) => u.username === name)?.displayName ?? name)

  const allTasks = useMemo(() => {
    const list: WorkTask[] = [
      ...(canReadDocs ? tasksFromOpenDocuments(docs, nowIso) : []),
      ...(canReadAppts ? tasksFromAppointments(appts, nowIso) : []),
      ...(canSeeTeam ? tasksFromAudit(auditEvents, nowIso) : []),
    ]
    const seen = new Map<string, WorkTask>()
    for (const t of list) seen.set(t.id, t)
    return sortTasks([...seen.values()])
  }, [docs, appts, auditEvents, nowIso, canReadDocs, canReadAppts, canSeeTeam])

  const { mine, team } = useMemo(
    () => splitMine(allTasks, username, canDecide),
    [allTasks, username, canDecide],
  )

  const completed: CompletedItem[] = useMemo(() => {
    if (canSeeTeam) return completedFromAudit(auditEvents)
    return completedFromActivity(activity)
  }, [canSeeTeam, auditEvents, activity])

  const visibleTasks = useMemo(() => {
    const base = tab === 'mine' ? mine : team
    return filterTasks(base, {
      q,
      kinds: fKind === 'ALL' ? 'ALL' : [fKind],
      stages: fStage === 'ALL' ? 'ALL' : [fStage],
      priorities: fPriority === 'ALL' ? 'ALL' : [fPriority],
      overdueOnly,
    })
  }, [tab, mine, team, q, fKind, fStage, fPriority, overdueOnly])

  const kpis = useMemo(() => {
    const open = allTasks.length
    const overdue = allTasks.filter((t) => t.overdue).length
    const dueSoon = allTasks.filter(
      (t) =>
        !t.overdue &&
        t.dueAt != null &&
        new Date(t.dueAt).getTime() - new Date(nowIso).getTime() <= 24 * 3_600_000,
    ).length
    const weekAgo = new Date(nowIso).getTime() - 7 * 24 * 3_600_000
    const doneWeek = completed.filter((c) => new Date(c.at).getTime() >= weekAgo).length
    return { open, overdue, dueSoon, doneWeek, mine: mine.length }
  }, [allTasks, completed, nowIso, mine])

  if (loading) return <Skeleton lines={8} label={t('work.loading')} />
  if (error && allTasks.length === 0)
    return <ErrorPanel message={error} onRetry={() => window.location.reload()} />

  const kinds: TaskKind[] = [...new Set(allTasks.map((t) => t.kind))]

  return (
    <>
      <div className="acc-hero">
        <h2>
          <Icon name="check" /> {t('work.title')}
        </h2>
        <p className="acc-muted" style={{ margin: '0 0 4px' }}>
          {t('work.subtitle')}
        </p>
        <div className="acc-chips">
          <span className="acc-chip">
            {kpis.mine} {t('work.mine')}
          </span>
          <span className="acc-chip-neutral acc-chip">
            {kpis.open} {t('work.openTotal')}
          </span>
          {kpis.overdue > 0 && (
            <span className="acc-chip-danger acc-chip">
              {kpis.overdue} {t('work.overdue')}
            </span>
          )}
          <span className="acc-chip-neutral acc-chip">{t('work.sla')}</span>
        </div>
      </div>

      {error && <ErrorPanel message={error} />}

      <div className="acc-kpis">
        <div className="acc-kpi">
          <h3>
            <Icon name="check" size={14} /> {t('work.kpi.mine')}
          </h3>
          <div className="acc-kpi-value">{kpis.mine}</div>
          <div className="acc-kpi-sub">{t('work.kpi.mineSub')}</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="x" size={14} /> {t('work.kpi.overdue')}
          </h3>
          <div className="acc-kpi-value">{kpis.overdue}</div>
          <div className="acc-kpi-sub">{t('work.kpi.overdueSub')}</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="calendar" size={14} /> {t('work.kpi.dueSoon')}
          </h3>
          <div className="acc-kpi-value">{kpis.dueSoon}</div>
          <div className="acc-kpi-sub">{t('work.kpi.dueSoonSub')}</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="approval" size={14} /> {t('work.kpi.done')}
          </h3>
          <div className="acc-kpi-value">{kpis.doneWeek}</div>
          <div className="acc-kpi-sub">{t('work.kpi.doneSub')}</div>
        </div>
      </div>

      <div className="acc-tabs" role="tablist" aria-label="Work queues">
        <button
          role="tab"
          aria-selected={tab === 'mine'}
          className={tab === 'mine' ? undefined : 'secondary'}
          onClick={() => setTab('mine')}
        >
          {t('work.tab.mine', { n: mine.length })}
        </button>
        {canSeeTeam && (
          <button
            role="tab"
            aria-selected={tab === 'team'}
            className={tab === 'team' ? undefined : 'secondary'}
            onClick={() => setTab('team')}
          >
            {t('work.tab.team', { n: team.length })}
          </button>
        )}
        <button
          role="tab"
          aria-selected={tab === 'done'}
          className={tab === 'done' ? undefined : 'secondary'}
          onClick={() => setTab('done')}
        >
          {t('work.tab.done', { n: completed.length })}
        </button>
      </div>

      {tab !== 'done' && (
        <>
          <div className="acc-toolbar" role="search">
            <VoiceInput
              type="search"
              aria-label={t('work.searchPh')}
              placeholder={t('work.searchPh')}
              value={q}
              onChange={setQ}
            />
            <select
              aria-label={t('work.kindAll')}
              value={fKind}
              onChange={(e) => setFKind(e.target.value as 'ALL' | TaskKind)}
            >
              <option value="ALL">{t('work.kindAll')}</option>
              {kinds.map((k) => (
                <option key={k} value={k}>
                  {kindLabel(k)}
                </option>
              ))}
            </select>
            <select
              aria-label={t('work.stageAll')}
              value={String(fStage)}
              onChange={(e) =>
                setFStage(e.target.value === 'ALL' ? 'ALL' : (Number(e.target.value) as StageIndex))
              }
            >
              <option value="ALL">{t('work.stageAll')}</option>
              {([0, 1, 2, 3, 4, 5] as StageIndex[]).map((i) => (
                <option key={i} value={i}>
                  {stageLabel(i)}
                </option>
              ))}
            </select>
            <select
              aria-label={t('work.prioAll')}
              value={fPriority}
              onChange={(e) => setFPriority(e.target.value as 'ALL' | TaskPriority)}
            >
              <option value="ALL">{t('work.prioAll')}</option>
              <option value="high">{t('work.prioHigh')}</option>
              <option value="medium">{t('work.prioMedium')}</option>
              <option value="normal">{t('work.prioNormal')}</option>
            </select>
            <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13.5 }}>
              <input
                type="checkbox"
                checked={overdueOnly}
                onChange={(e) => setOverdueOnly(e.target.checked)}
                style={{ width: 18, height: 18 }}
              />
              {t('work.overdueOnly')}
            </label>
          </div>
          <p className="acc-muted">{t('work.count', { n: visibleTasks.length })}</p>
          {visibleTasks.length === 0 && (
            <EmptyState
              title="Nichts zu tun"
              hint="Keine Aufgaben für diese Filter — Filter anpassen oder Ruhe genießen."
              icon="check"
            />
          )}
          {visibleTasks.map((t) => (
            <TaskCard key={t.id} task={t} displayName={displayName} />
          ))}
          <p className="acc-muted">
            Aufgaben entstehen aus Live-Objekten (kein separater Task-Speicher): Entwurfsprüfungen aus offenen
            KI-Entwürfen (48h-Prüf-SLA), Termine aus dem Kalender, Überarbeitungs-, Verifizierungs- und
            Versandschritte aus Audit-Ereignissen. Nicht Zugewiesenes ist Praxis-Pool-Arbeit — durch Öffnen
            des Patienten übernehmen.
          </p>
        </>
      )}

      {tab === 'done' && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>{t('work.doneTitle')}</h3>
          {completed.length === 0 && <p className="acc-muted">{t('work.doneEmpty')}</p>}
          <ul className="timeline" style={{ margin: 0 }}>
            {completed.slice(0, 100).map((c) => (
              <li key={c.id}>
                <span className="timeline-time">{formatDateTime(c.at)}</span>
                <div className="timeline-body">
                  <span className="badge approved">{t('work.doneBadge')}</span>
                  <span>
                    <b>{c.title}</b>
                    {c.actor ? ` · ${displayName(c.actor)}` : ''}
                  </span>
                  <span className="timeline-meta">
                    {[c.detail, c.patientRef].filter(Boolean).join(' · ')}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}

function TaskCard({ task, displayName }: { task: WorkTask; displayName: (n: string | null) => string }) {
  return (
    <div className="acc-expand" style={{ padding: '12px 16px' }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <PriorityDot priority={task.priority} overdue={task.overdue} />
        <b style={{ fontSize: 15 }}>{task.title}</b>
        <span className="acc-chip">{kindLabel(task.kind)}</span>
        {task.overdue ? (
          <span className="acc-chip-danger acc-chip">{t('work.overdueBadge')}</span>
        ) : task.priority === 'high' ? (
          <span className="acc-chip-danger acc-chip">{t('work.highBadge')}</span>
        ) : task.priority === 'medium' ? (
          <span className="acc-chip-warn acc-chip">{t('work.mediumBadge')}</span>
        ) : (
          <span className="acc-chip-neutral acc-chip">{t('work.normalBadge')}</span>
        )}
        <span className="badge pending">{stageLabel(task.stage)}</span>
        <span style={{ marginLeft: 'auto' }} className="acc-muted">
          {task.dueAt
            ? t('work.due', { when: formatDateTime(task.dueAt) })
            : t('work.created', { when: formatDateTime(task.createdAt) })}
        </span>
      </div>
      <p className="acc-muted" style={{ margin: '6px 0' }}>
        {task.detail}
      </p>
      <ol
        aria-label={`${t('work.lifecycle')} ${stageLabel(task.stage)}`}
        style={{ listStyle: 'none', margin: '8px 0', padding: 0, display: 'flex', gap: 4, flexWrap: 'wrap' }}
      >
        {([0, 1, 2, 3, 4, 5] as StageIndex[]).map((i) => {
          const label = stageLabel(i)
          return (
            <li
              key={i}
              aria-current={i === task.stage ? 'step' : undefined}
              title={label}
              style={{
                flex: '1 1 90px',
                fontSize: 11.5,
                fontWeight: i === task.stage ? 800 : 400,
                textAlign: 'center',
                padding: '4px 6px',
                borderRadius: 999,
                border: '1px solid var(--border)',
                background:
                  i < task.stage
                    ? 'var(--success-soft)'
                    : i === task.stage
                      ? 'var(--warning-soft)'
                      : 'transparent',
                borderColor: i === task.stage ? '#fedf89' : undefined,
                borderWidth: i === task.stage ? 2 : 1,
                color: i <= task.stage ? 'var(--text)' : 'var(--muted)',
              }}
            >
              {i + 1} · {label}
            </li>
          )
        })}
      </ol>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Avatar name={task.assignee ?? task.actor ?? '?'} size={24} />
          <span className="acc-muted" style={{ fontSize: 13 }}>
            {task.assignee
              ? displayName(task.assignee)
              : task.actor
                ? `${displayName(task.actor)} · Pool`
                : t('work.pool')}
          </span>
        </span>
        {task.patientName && (
          <span className="acc-muted" style={{ fontSize: 13 }}>
            {task.patientName}
          </span>
        )}
        <span style={{ flex: 1 }} />
        <Link className="link-btn" to={task.actionTo}>
          {task.actionLabel} →
        </Link>
      </div>
    </div>
  )
}

function PriorityDot({ priority, overdue }: { priority: TaskPriority; overdue: boolean }) {
  const color =
    overdue || priority === 'high'
      ? 'var(--danger)'
      : priority === 'medium'
        ? 'var(--warning)'
        : 'var(--success)'
  return (
    <span
      aria-hidden="true"
      style={{ width: 12, height: 12, borderRadius: '50%', background: color, flexShrink: 0 }}
    />
  )
}
