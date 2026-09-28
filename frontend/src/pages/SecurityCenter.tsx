import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { auditActionLabel, formatDateTime } from '../format'
import { Avatar, EmptyState, ErrorPanel, Icon, Skeleton, useToast } from '../ui'
import type { AdminUser, AuditEntry } from '../types'
import './SecurityCenter.css'
import './AdminControlCenter.css'

/**
 * Security & Audit Center — enterprise traceability console for administrators.
 *
 * Read-only over the existing append-only audit log (AUDIT_READ; PUT/DELETE are
 * rejected server-side with 405, so the UI offers no edit/delete affordances).
 * All enforcement stays server-side; this view explains WHO did WHAT, WHEN, on
 * which ENTITY, with what RESULT — separating security-sensitive events from
 * normal business activity.
 *
 * Coverage (existing infrastructure + two additive event types):
 * - login activity (LOGIN) and failed logins (LOGIN_FAILED, known users only)
 * - authorization denials (ACCESS_DENIED at the PermissionService)
 * - role/user/permission/consent/prompt/model changes, approvals, AI actions
 * Known blind spots are stated explicitly instead of faked (unauthenticated
 * 401s cannot be org-scoped; filter-level 403 blocks live in server logs only).
 */

type TabId = 'overview' | 'timeline' | 'inspector' | 'streams'

const TABS: { id: TabId; label: string }[] = [
  { id: 'overview', label: 'Security Overview' },
  { id: 'timeline', label: 'Audit Timeline' },
  { id: 'inspector', label: 'Event Inspector' },
  { id: 'streams', label: 'Business vs Security' },
]

type ResultKind = 'success' | 'denied' | 'failed' | 'decision' | 'warning' | 'admin' | 'info'

const RESULT_LABEL: Record<ResultKind, string> = {
  success: 'Success',
  denied: 'Denied',
  failed: 'Failed',
  decision: 'Decision',
  warning: 'Sensitive',
  admin: 'Admin change',
  info: 'Recorded',
}

const RESULT_HINT: Record<ResultKind, string> = {
  success: 'Action completed as requested.',
  denied: 'Authorization refused — required permission missing (HTTP 403).',
  failed: 'Authentication failed — no access granted.',
  decision: 'Human review decision (approval or rejection).',
  warning: 'Sensitive or exceptional event — deserves attention.',
  admin: 'Administrative configuration change.',
  info: 'Business activity recorded.',
}

/** Security-sensitive actions (accountability stream). Everything else is business. */
const SECURITY_ACTIONS = new Set([
  'LOGIN',
  'LOGIN_FAILED',
  'ACCESS_DENIED',
  'USER_CREATED',
  'USER_UPDATED',
  'USER_ROLE_CHANGED',
  'USER_ENABLED',
  'USER_DISABLED',
  'USER_PASSWORD_CHANGED',
  'USER_PASSWORD_RESET',
  'USER_PERMISSION_GRANTED',
  'USER_PERMISSION_REVOKED',
  'CONSENT_UPDATED',
  'AI_MODEL_CHANGED',
  'PROMPT_CREATED',
  'PROMPT_UPDATED',
  'PROMPT_OPTIMIZED',
  'EVALUATION_HISTORY_CLEARED',
  'PATIENT_PURGED',
  'AI_FALLBACK_USED',
])

const ACTION_GROUPS: { group: string; actions: string[] }[] = [
  { group: 'Authentication', actions: ['LOGIN', 'LOGIN_FAILED', 'ACCESS_DENIED'] },
  {
    group: 'Users & roles',
    actions: [
      'USER_CREATED',
      'USER_UPDATED',
      'USER_ROLE_CHANGED',
      'USER_ENABLED',
      'USER_DISABLED',
      'USER_PASSWORD_CHANGED',
      'USER_PASSWORD_RESET',
      'USER_PERMISSION_GRANTED',
      'USER_PERMISSION_REVOKED',
    ],
  },
  {
    group: 'Patients',
    actions: ['PATIENT_CREATED', 'PATIENT_UPDATED', 'PATIENT_PURGED'],
  },
  {
    group: 'AI & approvals',
    actions: [
      'AI_DOCUMENT_GENERATED',
      'AI_FALLBACK_USED',
      'DOCUMENT_APPROVED',
      'DOCUMENT_REJECTED',
      'COMMUNICATION_GENERATED',
      'COMMUNICATION_SENT',
    ],
  },
  {
    group: 'Configuration',
    actions: [
      'AI_MODEL_CHANGED',
      'PROMPT_CREATED',
      'PROMPT_UPDATED',
      'PROMPT_OPTIMIZED',
      'EVALUATION_HISTORY_CLEARED',
      'CONSENT_UPDATED',
    ],
  },
]

const ALL_ACTIONS = ACTION_GROUPS.flatMap((g) => g.actions)

function resultOf(action: string): ResultKind {
  switch (action) {
    case 'ACCESS_DENIED':
      return 'denied'
    case 'LOGIN_FAILED':
      return 'failed'
    case 'LOGIN':
    case 'DOCUMENT_APPROVED':
    case 'COMMUNICATION_SENT':
      return 'success'
    case 'DOCUMENT_REJECTED':
      return 'decision'
    case 'AI_FALLBACK_USED':
    case 'PATIENT_PURGED':
      return 'warning'
    default:
      if (
        action.startsWith('USER_') ||
        action === 'CONSENT_UPDATED' ||
        action.startsWith('PROMPT_') ||
        action === 'AI_MODEL_CHANGED' ||
        action === 'EVALUATION_HISTORY_CLEARED'
      )
        return 'admin'
      return 'info'
  }
}

async function fetchAction(action: string, cap: number): Promise<AuditEntry[]> {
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

export interface EnrichedEvent extends AuditEntry {
  result: ResultKind
  security: boolean
}

export default function SecurityCenter() {
  const { notify } = useToast()
  const [tab, setTab] = useState<TabId>('overview')
  const [events, setEvents] = useState<EnrichedEvent[]>([])
  const [users, setUsers] = useState<AdminUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [corpusNote, setCorpusNote] = useState('')

  // Filters
  const [fActor, setFActor] = useState('ALL')
  const [fAction, setFAction] = useState('ALL')
  const [fEntityType, setFEntityType] = useState('ALL')
  const [fEntityId, setFEntityId] = useState('')
  const [fFrom, setFFrom] = useState('')
  const [fTo, setFTo] = useState('')
  const [fResult, setFResult] = useState<'ALL' | ResultKind>('ALL')
  const [fSecurityOnly, setFSecurityOnly] = useState(false)
  const [fQuery, setFQuery] = useState('')

  const [selectedId, setSelectedId] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    ;(async () => {
      try {
        const perAction = await Promise.all(
          ALL_ACTIONS.map((a) => fetchAction(a, 400).catch(() => [] as AuditEntry[])),
        )
        if (cancelled) return
        const seen = new Map<number, AuditEntry>()
        for (const e of perAction.flat()) seen.set(e.id, e)
        const enriched: EnrichedEvent[] = [...seen.values()]
          .map((e) => ({ ...e, result: resultOf(e.action), security: SECURITY_ACTIONS.has(e.action) }))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        setEvents(enriched)
        setCorpusNote(
          `${enriched.length} events in scope (per-action cap 400 — narrow filters or open the full Audit Log for complete history)`,
        )
        const [u] = await Promise.allSettled([api.adminUsers().catch(() => [] as AdminUser[])])
        if (!cancelled && u.status === 'fulfilled') setUsers(u.value as AdminUser[])
        if (!cancelled) setError(null)
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Security data failed to load')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const actors = useMemo(() => [...new Set(events.map((e) => e.actor))].sort(), [events])
  const entityTypes = useMemo(() => [...new Set(events.map((e) => e.entityType ?? '–'))].sort(), [events])
  const displayName = (username: string) =>
    users.find((u) => u.username === username)?.displayName ?? username

  const filtered = useMemo(() => {
    const q = fQuery.trim().toLowerCase()
    return events.filter((e) => {
      if (fActor !== 'ALL' && e.actor !== fActor) return false
      if (fAction !== 'ALL' && e.action !== fAction) return false
      if (fEntityType !== 'ALL' && (e.entityType ?? '–') !== fEntityType) return false
      if (fEntityId.trim() && String(e.entityId ?? '') !== fEntityId.trim()) return false
      if (fResult !== 'ALL' && e.result !== fResult) return false
      if (fSecurityOnly && !e.security) return false
      if (fFrom && e.createdAt.slice(0, 10) < fFrom) return false
      if (fTo && e.createdAt.slice(0, 10) > fTo) return false
      if (
        q &&
        !`${e.actor} ${e.action} ${e.detail ?? ''} ${e.entityType ?? ''} ${e.entityId ?? ''}`
          .toLowerCase()
          .includes(q)
      )
        return false
      return true
    })
  }, [events, fActor, fAction, fEntityType, fEntityId, fResult, fSecurityOnly, fFrom, fTo, fQuery])

  const stats = useMemo(() => {
    const since = (days: number) => {
      const cut = new Date()
      cut.setDate(cut.getDate() - days)
      return events.filter((e) => new Date(e.createdAt) >= cut)
    }
    const week = since(7)
    const by = (actions: string[], list: EnrichedEvent[] = events) =>
      list.filter((e) => actions.includes(e.action))
    return {
      activeUsers: users.filter((u) => u.enabled).length,
      admins: users.filter((u) => u.role === 'ADMIN' && u.enabled).length,
      logins7d: by(['LOGIN'], week).length,
      failedLogins: by(['LOGIN_FAILED']).length,
      failedLogins7d: by(['LOGIN_FAILED'], week).length,
      denials: by(['ACCESS_DENIED']).length,
      denials7d: by(['ACCESS_DENIED'], week).length,
      adminChanges: by([
        'USER_CREATED',
        'USER_UPDATED',
        'USER_ROLE_CHANGED',
        'USER_ENABLED',
        'USER_DISABLED',
        'USER_PASSWORD_CHANGED',
        'USER_PASSWORD_RESET',
        'USER_PERMISSION_GRANTED',
        'USER_PERMISSION_REVOKED',
      ]).length,
      sensitive: events.filter((e) => e.security && !['LOGIN'].includes(e.action)).length,
      aiActions: by(['AI_DOCUMENT_GENERATED', 'AI_FALLBACK_USED']).length,
      approvals: by(['DOCUMENT_APPROVED', 'DOCUMENT_REJECTED']).length,
      securityStream: events.filter((e) => e.security).length,
      businessStream: events.filter((e) => !e.security).length,
    }
  }, [events, users])

  const inspect = (id: number) => {
    setSelectedId(id)
    setTab('inspector')
  }

  if (loading) return <Skeleton lines={8} label="Security & Audit Center is loading" />
  if (error && events.length === 0)
    return <ErrorPanel message={error} onRetry={() => window.location.reload()} />

  const selected = selectedId != null ? (events.find((e) => e.id === selectedId) ?? null) : null

  return (
    <>
      <div className="acc-hero">
        <h2>
          <Icon name="audit" /> Security & Audit Center
        </h2>
        <p className="acc-muted" style={{ margin: '0 0 4px' }}>
          Enterprise traceability — who did what, when, on which entity, with what result. Append-only by
          architecture: history can never be edited or deleted through the UI.
        </p>
        <div className="acc-chips">
          <span className="acc-chip">{events.length} events in scope</span>
          <span className="acc-chip-neutral acc-chip">{stats.securityStream} security-sensitive</span>
          <span className="acc-chip-neutral acc-chip">{stats.businessStream} business activity</span>
          <span className="acc-chip-danger acc-chip">
            {stats.denials} denials · {stats.failedLogins} failed logins
          </span>
        </div>
      </div>

      {error && <ErrorPanel message={error} />}

      <div className="sec-append" role="note">
        <b>Append-only guarantee:</b> audit entries are immutable — the API rejects edits and deletions
        (PUT/DELETE → 405), and this console offers no modify affordances. Purge of patient data (GDPR)
        removes that patient&apos;s trail by design and leaves a{' '}
        <span className="badge rejected">PATIENT_PURGED</span> tombstone.
      </div>

      <div className="acc-tabs" role="tablist" aria-label="Security sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? undefined : 'secondary'}
            onClick={() => setTab(t.id)}
            disabled={t.id === 'inspector' && selectedId == null}
            title={t.id === 'inspector' && selectedId == null ? 'Select an event first' : undefined}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <OverviewTab stats={stats} events={events} displayName={displayName} onInspect={inspect} />
      )}

      {tab === 'timeline' && (
        <>
          <FilterBar
            actors={actors}
            entityTypes={entityTypes}
            fActor={fActor}
            setFActor={setFActor}
            fAction={fAction}
            setFAction={setFAction}
            fEntityType={fEntityType}
            setFEntityType={setFEntityType}
            fEntityId={fEntityId}
            setFEntityId={setFEntityId}
            fFrom={fFrom}
            setFFrom={setFFrom}
            fTo={fTo}
            setFTo={setFTo}
            fResult={fResult}
            setFResult={setFResult}
            fSecurityOnly={fSecurityOnly}
            setFSecurityOnly={setFSecurityOnly}
            fQuery={fQuery}
            setFQuery={setFQuery}
            onReset={() => {
              setFActor('ALL')
              setFAction('ALL')
              setFEntityType('ALL')
              setFEntityId('')
              setFFrom('')
              setFTo('')
              setFResult('ALL')
              setFSecurityOnly(false)
              setFQuery('')
            }}
          />
          <p className="acc-muted">
            {filtered.length} / {events.length} events · {corpusNote}
          </p>
          <TimelineList events={filtered} displayName={displayName} onInspect={inspect} notify={notify} />
        </>
      )}

      {tab === 'inspector' && <InspectorTab selected={selected} displayName={displayName} users={users} />}

      {tab === 'streams' && <StreamsTab events={events} displayName={displayName} onInspect={inspect} />}
    </>
  )
}

/* ============================== OVERVIEW ============================== */

function OverviewTab({
  stats,
  events,
  displayName,
  onInspect,
}: {
  stats: {
    activeUsers: number
    admins: number
    logins7d: number
    failedLogins: number
    failedLogins7d: number
    denials: number
    denials7d: number
    adminChanges: number
    sensitive: number
    aiActions: number
    approvals: number
  }
  events: EnrichedEvent[]
  displayName: (u: string) => string
  onInspect: (id: number) => void
}) {
  const recentDenials = events.filter((e) => e.result === 'denied' || e.result === 'failed').slice(0, 5)
  const recentSensitive = events.filter((e) => e.security && e.result !== 'success').slice(0, 5)
  return (
    <>
      <div className="acc-kpis">
        <div className="acc-kpi">
          <h3>
            <Icon name="users" size={14} /> Active users
          </h3>
          <div className="acc-kpi-value">{stats.activeUsers}</div>
          <div className="acc-kpi-sub">{stats.admins} admins enabled</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="check" size={14} /> Logins · 7 days
          </h3>
          <div className="acc-kpi-value">{stats.logins7d}</div>
          <div className="acc-kpi-sub">successful authentications</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="x" size={14} /> Failed logins
          </h3>
          <div className="acc-kpi-value">{stats.failedLogins}</div>
          <div className="acc-kpi-sub">{stats.failedLogins7d} in last 7 days</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="shield" size={14} /> Auth denials
          </h3>
          <div className="acc-kpi-value">{stats.denials}</div>
          <div className="acc-kpi-sub">{stats.denials7d} in last 7 days · HTTP 403</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="edit" size={14} /> Admin changes
          </h3>
          <div className="acc-kpi-value">{stats.adminChanges}</div>
          <div className="acc-kpi-sub">user / role / permission events</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="audit" size={14} /> Sensitive actions
          </h3>
          <div className="acc-kpi-value">{stats.sensitive}</div>
          <div className="acc-kpi-sub">excl. routine logins</div>
        </div>
      </div>

      <div className="acc-grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Needs attention</h3>
          {recentDenials.length === 0 && (
            <p className="acc-muted">No denials or failed logins in scope — clean.</p>
          )}
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
            {recentDenials.map((e) => (
              <li key={e.id}>
                <ResultBadge result={e.result} /> <b>{displayName(e.actor)}</b>{' '}
                <span className="acc-muted">
                  · {auditActionLabel(e.action)} · {formatDateTime(e.createdAt)}
                </span>{' '}
                <button
                  className="secondary"
                  style={{ minHeight: 26, padding: '1px 8px', fontSize: 12 }}
                  onClick={() => onInspect(e.id)}
                >
                  Inspect →
                </button>
              </li>
            ))}
          </ul>
          <h3 style={{ marginBottom: 4 }}>Recent sensitive events</h3>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
            {recentSensitive.slice(0, 5).map((e) => (
              <li key={e.id}>
                <ResultBadge result={e.result} /> {auditActionLabel(e.action)}{' '}
                <span className="acc-muted">
                  · {displayName(e.actor)} · {formatDateTime(e.createdAt)}
                </span>
              </li>
            ))}
          </ul>
          {recentSensitive.length === 0 && <p className="acc-muted">None.</p>}
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Coverage & blind spots (honest)</h3>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
            <li>
              <b>Tracked:</b> successful + failed logins (known users), every authorization denial with
              missing permission, all user/role/permission changes, patient access events, AI
              generations/decisions, approvals, config changes.
            </li>
            <li>
              <b>Not attributable:</b> login attempts with unknown usernames and unauthenticated (401)
              requests cannot be org-scoped — they never enter any tenant&apos;s audit log by design.
            </li>
            <li>
              <b>Server logs only:</b> rate-limit (429) and origin-filter (403) blocks at the filter layer.
            </li>
            <li>
              <b>AI actions in scope:</b> {stats.aiActions} generations/fallbacks · {stats.approvals} approval
              decisions.
            </li>
          </ul>
          <div className="row" style={{ marginTop: 8 }}>
            <Link className="link-btn" to="/audit">
              Full Audit Log →
            </Link>
          </div>
        </div>
      </div>
    </>
  )
}

export function ResultBadge({ result }: { result: ResultKind }) {
  return (
    <span className={`sec-result sec-result-${result}`} title={RESULT_HINT[result]}>
      {RESULT_LABEL[result]}
    </span>
  )
}

/* ============================== FILTERS ============================== */

function FilterBar(props: {
  actors: string[]
  entityTypes: string[]
  fActor: string
  setFActor: (v: string) => void
  fAction: string
  setFAction: (v: string) => void
  fEntityType: string
  setFEntityType: (v: string) => void
  fEntityId: string
  setFEntityId: (v: string) => void
  fFrom: string
  setFFrom: (v: string) => void
  fTo: string
  setFTo: (v: string) => void
  fResult: 'ALL' | ResultKind
  setFResult: (v: 'ALL' | ResultKind) => void
  fSecurityOnly: boolean
  setFSecurityOnly: (v: boolean) => void
  fQuery: string
  setFQuery: (v: string) => void
  onReset: () => void
}) {
  const p = props
  return (
    <>
      <div className="acc-toolbar" role="search">
        <input
          type="search"
          aria-label="Search audit events"
          placeholder="Search — user, action, detail, entity …"
          value={p.fQuery}
          onChange={(e) => p.setFQuery(e.target.value)}
        />
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13.5 }}>
          <input
            type="checkbox"
            checked={p.fSecurityOnly}
            onChange={(e) => p.setFSecurityOnly(e.target.checked)}
            style={{ width: 18, height: 18 }}
          />
          Security-related only
        </label>
      </div>
      <div className="filters" style={{ marginBottom: 12 }}>
        <div>
          <label htmlFor="sec-actor">User</label>
          <select id="sec-actor" value={p.fActor} onChange={(e) => p.setFActor(e.target.value)}>
            <option value="ALL">All users</option>
            {p.actors.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="sec-action">Event type</label>
          <select id="sec-action" value={p.fAction} onChange={(e) => p.setFAction(e.target.value)}>
            <option value="ALL">All event types</option>
            {ACTION_GROUPS.map((g) => (
              <optgroup key={g.group} label={g.group}>
                {g.actions.map((a) => (
                  <option key={a} value={a}>
                    {auditActionLabel(a)} ({a})
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="sec-entity">Entity type</label>
          <select id="sec-entity" value={p.fEntityType} onChange={(e) => p.setFEntityType(e.target.value)}>
            <option value="ALL">All entities</option>
            {p.entityTypes.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="sec-entity-id">Entity ID</label>
          <input
            id="sec-entity-id"
            inputMode="numeric"
            placeholder="e.g. 12"
            value={p.fEntityId}
            onChange={(e) => p.setFEntityId(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="sec-from">From (date)</label>
          <input id="sec-from" type="date" value={p.fFrom} onChange={(e) => p.setFFrom(e.target.value)} />
        </div>
        <div>
          <label htmlFor="sec-to">To (date)</label>
          <input id="sec-to" type="date" value={p.fTo} onChange={(e) => p.setFTo(e.target.value)} />
        </div>
        <div>
          <label htmlFor="sec-result">Result</label>
          <select
            id="sec-result"
            value={p.fResult}
            onChange={(e) => p.setFResult(e.target.value as 'ALL' | ResultKind)}
          >
            <option value="ALL">All results</option>
            {(Object.keys(RESULT_LABEL) as ResultKind[]).map((r) => (
              <option key={r} value={r}>
                {RESULT_LABEL[r]}
              </option>
            ))}
          </select>
        </div>
        <div style={{ alignSelf: 'end' }}>
          <button className="secondary" onClick={p.onReset}>
            Reset filters
          </button>
        </div>
      </div>
    </>
  )
}

/* ============================== TIMELINE ============================== */

function TimelineList({
  events,
  displayName,
  onInspect,
  notify,
}: {
  events: EnrichedEvent[]
  displayName: (u: string) => string
  onInspect: (id: number) => void
  notify: (msg: string, kind?: 'success' | 'error' | 'info') => void
}) {
  const exportCsv = () => {
    const esc = (v: string | number | null | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const head = 'ID;Time;User;Action;Result;Entity;Patient;Model;Workflow;Detail'
    const lines = events
      .slice(0, 5000)
      .map((e) =>
        [
          e.id,
          e.createdAt,
          e.actor,
          e.action,
          RESULT_LABEL[e.result],
          e.entityType ? `${e.entityType} #${e.entityId ?? '–'}` : '',
          e.patientId ?? '',
          e.model ?? '',
          e.promptVersion ?? '',
          (e.detail ?? '').replace(/[\r\n]+/g, ' '),
        ]
          .map(esc)
          .join(';'),
      )
    const blob = new Blob(['\uFEFF' + [head, ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'security-audit.csv'
    a.click()
    URL.revokeObjectURL(url)
    notify(`Exported ${lines.length} events`, 'success')
  }

  if (events.length === 0)
    return (
      <EmptyState
        title="No events match"
        hint="Adjust user, type, entity, date, result or security filters."
        icon="audit"
      />
    )
  return (
    <div className="card">
      <div className="row" style={{ marginBottom: 8 }}>
        <span className="acc-muted">{events.length} events (immutable — no edit or delete possible)</span>
        <span style={{ flex: 1 }} />
        <button className="secondary" onClick={exportCsv}>
          <Icon name="download" size={15} /> CSV export
        </button>
      </div>
      <ul className="timeline" style={{ margin: 0 }}>
        {events.slice(0, 300).map((e) => (
          <li key={e.id}>
            <span className="timeline-time">{formatDateTime(e.createdAt)}</span>
            <div className="timeline-body">
              <ResultBadge result={e.result} />
              <span>
                <b>WHO</b> {displayName(e.actor)} <span className="acc-muted">({e.actor})</span>
                {' · '}
                <b>WHAT</b> {auditActionLabel(e.action)}
                {e.entityType && (
                  <>
                    {' '}
                    {' · '}
                    <b>ENTITY</b> {e.entityType}
                    {e.entityId != null ? ` #${e.entityId}` : ''}
                  </>
                )}
                {e.patientId != null && <span className="acc-muted"> · patient #{e.patientId}</span>}
              </span>
              <span className="timeline-meta">{e.detail}</span>
              <span>
                <button
                  className="secondary"
                  style={{ minHeight: 26, padding: '1px 8px', fontSize: 12 }}
                  onClick={() => onInspect(e.id)}
                >
                  Inspect #{e.id} →
                </button>
              </span>
            </div>
          </li>
        ))}
      </ul>
      {events.length > 300 && <p className="acc-muted">Showing first 300 — narrow the filters.</p>}
    </div>
  )
}

/* ============================== INSPECTOR ============================== */

function InspectorTab({
  selected,
  displayName,
  users,
}: {
  selected: EnrichedEvent | null
  displayName: (u: string) => string
  users: AdminUser[]
}) {
  if (!selected)
    return <EmptyState title="No event selected" hint="Pick an event in the timeline first." icon="search" />
  const user = users.find((u) => u.username === selected.actor)
  return (
    <>
      <div className="card">
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <b style={{ fontSize: 17 }}>
            Event #{selected.id} — {auditActionLabel(selected.action)}
          </b>
          <ResultBadge result={selected.result} />
          {selected.security ? (
            <span className="acc-chip-danger acc-chip">security-sensitive</span>
          ) : (
            <span className="acc-chip-neutral acc-chip">business activity</span>
          )}
          <span className="acc-muted" style={{ marginLeft: 'auto' }}>
            {formatDateTime(selected.createdAt)}
          </span>
        </div>
        <p className="acc-muted">{RESULT_HINT[selected.result]}</p>
        <div className="sec-inspector-grid">
          <div className="sec-inspector-cell">
            <span className="sec-field-label">WHO — user</span>
            <div className="sec-who">
              <Avatar name={displayName(selected.actor)} size={26} />
              <b>{displayName(selected.actor)}</b>
            </div>
            <div className="acc-muted">
              login: {selected.actor}
              {selected.actorUserId != null ? ` · user #${selected.actorUserId}` : ''}
              {user ? ` · ${user.role} · ${user.organisation}` : ''}
            </div>
          </div>
          <div className="sec-inspector-cell">
            <span className="sec-field-label">WHAT — action</span>
            <div>
              <b>{selected.action}</b>
            </div>
            <div className="acc-muted">{auditActionLabel(selected.action)}</div>
          </div>
          <div className="sec-inspector-cell">
            <span className="sec-field-label">WHEN — timestamp</span>
            <div>
              <b>{formatDateTime(selected.createdAt)}</b>
            </div>
            <div className="acc-muted">{selected.createdAt}</div>
          </div>
          <div className="sec-inspector-cell">
            <span className="sec-field-label">ENTITY — scope</span>
            <div>
              <b>
                {selected.entityType ?? '–'}
                {selected.entityId != null ? ` #${selected.entityId}` : ''}
              </b>
            </div>
            <div className="acc-muted">
              {selected.patientId != null ? `patient #${selected.patientId}` : 'no patient reference'}
            </div>
          </div>
          <div className="sec-inspector-cell">
            <span className="sec-field-label">RESULT — outcome</span>
            <div>
              <ResultBadge result={selected.result} />
            </div>
            <div className="acc-muted">{RESULT_HINT[selected.result]}</div>
          </div>
          <div className="sec-inspector-cell">
            <span className="sec-field-label">AI context</span>
            <div>
              <b>{selected.model ?? '–'}</b>
            </div>
            <div className="acc-muted">
              {selected.promptVersion ? `workflow ${selected.promptVersion}` : 'no model context'}
            </div>
          </div>
        </div>
        <b style={{ fontSize: 13 }}>Recorded detail (verbatim, immutable)</b>
        <pre className="draft" style={{ marginTop: 4 }}>
          {selected.detail || '–'}
        </pre>
        <div className="row" style={{ marginTop: 10 }}>
          {selected.patientId != null && (
            <Link className="link-btn" to={`/patients/${selected.patientId}`}>
              Open patient #{selected.patientId} →
            </Link>
          )}
          {selected.entityType === 'USER' && selected.entityId != null && (
            <Link className="link-btn" to={`/admin/users/${selected.entityId}/permissions`}>
              Open user #{selected.entityId} rights →
            </Link>
          )}
          <Link className="link-btn" to="/audit">
            Full Audit Log →
          </Link>
        </div>
        <p className="acc-muted">
          This record cannot be modified or deleted — not even by administrators (API answers 405).
          Corrections happen exclusively as new events.
        </p>
      </div>
    </>
  )
}

/* ============================== STREAMS ============================== */

function StreamsTab({
  events,
  displayName,
  onInspect,
}: {
  events: EnrichedEvent[]
  displayName: (u: string) => string
  onInspect: (id: number) => void
}) {
  const [stream, setStream] = useState<'security' | 'business'>('security')
  const list = events.filter((e) => (stream === 'security' ? e.security : !e.security))
  return (
    <>
      <div className="acc-toolbar">
        <button
          className={stream === 'security' ? undefined : 'secondary'}
          onClick={() => setStream('security')}
        >
          Security-sensitive ({events.filter((e) => e.security).length})
        </button>
        <button
          className={stream === 'business' ? undefined : 'secondary'}
          onClick={() => setStream('business')}
        >
          Business activity ({events.filter((e) => !e.security).length})
        </button>
      </div>
      <div className={`sec-stream ${stream === 'security' ? 'sec-stream-security' : 'sec-stream-business'}`}>
        {stream === 'security' ? (
          <p className="acc-muted" style={{ margin: 0 }}>
            <b>Security stream:</b> authentication, authorization denials, user/role/permission lifecycle,
            consent, AI model/prompt changes, purges, fallbacks. The accountability record — every entry
            answers who changed the system&apos;s trust posture.
          </p>
        ) : (
          <p className="acc-muted" style={{ margin: 0 }}>
            <b>Business stream:</b> patient creation/updates, AI generations, approvals, rejections,
            communications. Clinical work ordered by time — without security noise.
          </p>
        )}
      </div>
      <div className="card">
        {list.length === 0 && <p className="acc-muted">No events in this stream.</p>}
        <ul className="timeline" style={{ margin: 0 }}>
          {list.slice(0, 200).map((e) => (
            <li key={e.id}>
              <span className="timeline-time">{formatDateTime(e.createdAt)}</span>
              <div className="timeline-body">
                <ResultBadge result={e.result} />
                <span>
                  <b>{displayName(e.actor)}</b> · {auditActionLabel(e.action)}
                  {e.entityType ? ` · ${e.entityType}${e.entityId != null ? ` #${e.entityId}` : ''}` : ''}
                </span>
                <span className="timeline-meta">{e.detail}</span>
                <span>
                  <button
                    className="secondary"
                    style={{ minHeight: 26, padding: '1px 8px', fontSize: 12 }}
                    onClick={() => onInspect(e.id)}
                  >
                    Inspect →
                  </button>
                </span>
              </div>
            </li>
          ))}
        </ul>
        {list.length > 200 && <p className="acc-muted">Showing first 200.</p>}
      </div>
    </>
  )
}
