import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { hasPermission } from '../rolePermissions'
import { auditActionLabel, documentStatusLabel, formatDateTime } from '../format'
import { AiWorkflowBanner } from '../components/AiProvenance'
import { Avatar, DocCompare, EmptyState, ErrorPanel, Icon, Skeleton, useToast } from '../ui'
import type {
  AdminUser,
  AiConsent,
  AiModels,
  AuditEntry,
  Document,
  OpenDocument,
  PatientDetail,
  PromptEntry,
  PromptEvaluation,
  ProviderEntry,
} from '../types'
import './AiGovernance.css'
import './AdminControlCenter.css'

/**
 * AI Governance Center — transparency, control and human supervision of the
 * JT Health AI workflow. Display-only console; all enforcement (approval
 * ownership, prompt confidentiality, audit append-only) stays server-side.
 *
 * Data sources (existing, read-only):
 * - audit log AI actions (AI_DOCUMENT_GENERATED / DOCUMENT_APPROVED /
 *   DOCUMENT_REJECTED / AI_FALLBACK_USED / COMMUNICATION_* / AI_MODEL_CHANGED /
 *   PROMPT_*) correlated by entity DOCUMENTATION#id
 * - open DRAFT documents, providers, prompts, model config, consent, evaluations
 *
 * Honestly marked as NOT instrumented: per-request latency, token counts and
 * monetary cost (the backend records provider/model/prompt/timestamps only).
 */

type TabId = 'dashboard' | 'generations' | 'detail' | 'approvals' | 'providers' | 'errors' | 'config'

const TABS: { id: TabId; label: string }[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'generations', label: 'Generierungen' },
  { id: 'detail', label: 'Generierungsdetail' },
  { id: 'approvals', label: 'Freigaben' },
  { id: 'providers', label: 'Provider & Modelle' },
  { id: 'errors', label: 'Fehler & Qualität' },
  { id: 'config', label: 'Konfiguration & Ablauf' },
]

const DOC_ACTIONS = ['AI_DOCUMENT_GENERATED', 'DOCUMENT_APPROVED', 'DOCUMENT_REJECTED', 'AI_FALLBACK_USED']

/** One AI generation lifecycle, correlated from audit events. */
export interface Generation {
  docId: number
  patientId: number | null
  creator: string
  model: string | null
  promptVersion: string | null
  createdAt: string
  approvedBy: string | null
  approvedAt: string | null
  rejectedBy: string | null
  rejectedAt: string | null
  fallback: boolean
  fallbackAt: string | null
  status: 'DRAFT' | 'APPROVED' | 'REJECTED'
}

function entityKey(e: AuditEntry): string {
  return `${e.entityType ?? '?'}#${e.entityId ?? '?'}`
}

function toGenerations(events: AuditEntry[]): Generation[] {
  const byDoc = new Map<string, AuditEntry[]>()
  for (const e of events) {
    if (e.entityType !== 'DOCUMENTATION' || e.entityId == null) continue
    const list = byDoc.get(entityKey(e)) ?? []
    list.push(e)
    byDoc.set(entityKey(e), list)
  }
  const out: Generation[] = []
  for (const list of byDoc.values()) {
    const gen = list.find((e) => e.action === 'AI_DOCUMENT_GENERATED')
    if (!gen) continue
    const approved = list.find((e) => e.action === 'DOCUMENT_APPROVED')
    const rejected = list.find((e) => e.action === 'DOCUMENT_REJECTED')
    const fallback = list.find((e) => e.action === 'AI_FALLBACK_USED')
    out.push({
      docId: gen.entityId as number,
      patientId: gen.patientId,
      creator: gen.actor,
      model: gen.model,
      promptVersion: gen.promptVersion,
      createdAt: gen.createdAt,
      approvedBy: approved?.actor ?? null,
      approvedAt: approved?.createdAt ?? null,
      rejectedBy: rejected?.actor ?? null,
      rejectedAt: rejected?.createdAt ?? null,
      fallback: !!fallback,
      fallbackAt: fallback?.createdAt ?? null,
      status: approved ? 'APPROVED' : rejected ? 'REJECTED' : 'DRAFT',
    })
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

async function fetchAction(action: string, cap: number): Promise<AuditEntry[]> {
  const out: AuditEntry[] = []
  let page = 0
  for (;;) {
    const r = await api.auditPage(page, 100, '', action)
    out.push(...r.content)
    if (out.length >= r.totalElements || out.length >= cap) break
    if (page + 1 >= r.totalPages) break
    page += 1
  }
  return out.slice(0, cap)
}

function median(values: number[]): number | null {
  if (values.length === 0) return null
  const s = [...values].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

function hoursBetween(a: string, b: string): number {
  return (new Date(b).getTime() - new Date(a).getTime()) / 3_600_000
}

export default function AiGovernance() {
  const { user } = useAuth()
  const { notify } = useToast()
  const [tab, setTab] = useState<TabId>('dashboard')

  const [events, setEvents] = useState<AuditEntry[]>([])
  const [commEvents, setCommEvents] = useState<AuditEntry[]>([])
  const [configEvents, setConfigEvents] = useState<AuditEntry[]>([])
  const [openDocs, setOpenDocs] = useState<OpenDocument[]>([])
  const [providers, setProviders] = useState<ProviderEntry[]>([])
  const [prompts, setPrompts] = useState<PromptEntry[]>([])
  const [aiModels, setAiModels] = useState<AiModels | null>(null)
  const [consent, setConsent] = useState<AiConsent | null>(null)
  const [evals, setEvals] = useState<PromptEvaluation[]>([])
  const [users, setUsers] = useState<AdminUser[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Filters for generation history
  const [fFrom, setFFrom] = useState('')
  const [fTo, setFTo] = useState('')
  const [fActor, setFActor] = useState('ALL')
  const [fPatient, setFPatient] = useState('')
  const [fModel, setFModel] = useState('ALL')
  const [fStatus, setFStatus] = useState<'ALL' | Generation['status']>('ALL')
  const [fPrompt, setFPrompt] = useState('ALL')
  const [fQuery, setFQuery] = useState('')

  // Detail selection + cached patient documents
  const [selected, setSelected] = useState<{ patientId: number; docId: number } | null>(null)
  const [patientCache, setPatientCache] = useState<Record<number, PatientDetail>>({})
  const [detailLoading, setDetailLoading] = useState(false)

  // Edited-sample analysis (approvals tab)
  const [sample, setSample] = useState<Record<number, boolean | null>>({})
  const [sampleBusy, setSampleBusy] = useState(false)

  const canManagePrompts = hasPermission(user, 'AI_PROMPT_MANAGE')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    ;(async () => {
      try {
        const [docEvents, comm, cfg] = await Promise.all([
          Promise.all(DOC_ACTIONS.map((a) => fetchAction(a, 500).catch(() => [] as AuditEntry[]))),
          Promise.all(
            ['COMMUNICATION_GENERATED', 'COMMUNICATION_SENT'].map((a) =>
              fetchAction(a, 100).catch(() => [] as AuditEntry[]),
            ),
          ),
          Promise.all(
            ['AI_MODEL_CHANGED', 'PROMPT_UPDATED', 'PROMPT_OPTIMIZED', 'PROMPT_CREATED'].map((a) =>
              fetchAction(a, 50).catch(() => [] as AuditEntry[]),
            ),
          ),
        ])
        if (cancelled) return
        setEvents(docEvents.flat())
        setCommEvents(comm.flat())
        setConfigEvents(cfg.flat().sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
        const settled = await Promise.allSettled([
          api.dashboardOpenDocuments(),
          api.adminProviders().catch(() => [] as ProviderEntry[]),
          api.adminPrompts().catch(() => [] as PromptEntry[]),
          api.aiModels().catch(() => null),
          api.aiConsent().catch(() => null),
          api.evalList().catch(() => [] as PromptEvaluation[]),
          api.adminUsers().catch(() => [] as AdminUser[]),
        ])
        if (cancelled) return
        if (settled[0].status === 'fulfilled') setOpenDocs(settled[0].value)
        if (settled[1].status === 'fulfilled') setProviders(settled[1].value as ProviderEntry[])
        if (settled[2].status === 'fulfilled') setPrompts(settled[2].value as PromptEntry[])
        if (settled[3].status === 'fulfilled') setAiModels(settled[3].value as AiModels | null)
        if (settled[4].status === 'fulfilled') setConsent(settled[4].value as AiConsent | null)
        if (settled[5].status === 'fulfilled') setEvals(settled[5].value as PromptEvaluation[])
        if (settled[6].status === 'fulfilled') setUsers(settled[6].value as AdminUser[])
        setError(null)
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'AI governance data failed to load')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const generations = useMemo(() => toGenerations(events), [events])

  const actors = useMemo(() => [...new Set(generations.map((g) => g.creator))].sort(), [generations])
  const models = useMemo(() => [...new Set(generations.map((g) => g.model ?? '–'))].sort(), [generations])
  const promptVersions = useMemo(
    () => [...new Set(generations.map((g) => g.promptVersion ?? '–'))].sort(),
    [generations],
  )

  const filtered = useMemo(() => {
    const q = fQuery.trim().toLowerCase()
    return generations.filter((g) => {
      if (fActor !== 'ALL' && g.creator !== fActor) return false
      if (fModel !== 'ALL' && (g.model ?? '–') !== fModel) return false
      if (fStatus !== 'ALL' && g.status !== fStatus) return false
      if (fPrompt !== 'ALL' && (g.promptVersion ?? '–') !== fPrompt) return false
      if (fPatient.trim() && String(g.patientId ?? '') !== fPatient.trim()) return false
      if (fFrom && g.createdAt.slice(0, 10) < fFrom) return false
      if (fTo && g.createdAt.slice(0, 10) > fTo) return false
      if (
        q &&
        !`${g.docId} ${g.creator} ${g.model ?? ''} ${g.promptVersion ?? ''} ${g.approvedBy ?? ''} ${g.rejectedBy ?? ''}`
          .toLowerCase()
          .includes(q)
      )
        return false
      return true
    })
  }, [generations, fActor, fModel, fStatus, fPrompt, fPatient, fFrom, fTo, fQuery])

  const stats = useMemo(() => {
    const approved = generations.filter((g) => g.status === 'APPROVED')
    const rejected = generations.filter((g) => g.status === 'REJECTED')
    const pending = generations.filter((g) => g.status === 'DRAFT')
    const decisionHours = [...approved, ...rejected]
      .map((g) => {
        const at = g.approvedAt ?? g.rejectedAt
        if (!at) return null
        const h = hoursBetween(g.createdAt, at)
        return Number.isFinite(h) && h >= 0 ? h : null
      })
      .filter((h): h is number => h != null)
    const reviewers = new Map<string, { approved: number; rejected: number }>()
    for (const g of [...approved, ...rejected]) {
      const name = g.approvedBy ?? g.rejectedBy ?? '?'
      const r = reviewers.get(name) ?? { approved: 0, rejected: 0 }
      if (g.status === 'APPROVED') r.approved += 1
      else r.rejected += 1
      reviewers.set(name, r)
    }
    const byModel = new Map<string, number>()
    for (const g of generations) byModel.set(g.model ?? '–', (byModel.get(g.model ?? '–') ?? 0) + 1)
    return {
      total: generations.length,
      approved: approved.length,
      rejected: rejected.length,
      pending: pending.length,
      fallbacks: generations.filter((g) => g.fallback).length,
      approvalRate: generations.length ? Math.round((approved.length / generations.length) * 100) : null,
      medianHours: median(decisionHours),
      reviewers: [...reviewers.entries()].sort(
        (a, b) => b[1].approved + b[1].rejected - (a[1].approved + a[1].rejected),
      ),
      byModel: [...byModel.entries()].sort((a, b) => b[1] - a[1]),
    }
  }, [generations])

  const daily = useMemo(() => {
    const map = new Map<string, number>()
    for (const g of generations) {
      const day = g.createdAt.slice(0, 10)
      map.set(day, (map.get(day) ?? 0) + 1)
    }
    return [...map.entries()].sort().slice(-14)
  }, [generations])

  const openDetail = (patientId: number | null, docId: number) => {
    if (patientId == null) {
      notify('Für diese Generierung ist keine Patientenreferenz gespeichert', 'error')
      return
    }
    setSelected({ patientId, docId })
    setTab('detail')
    void ensurePatient(patientId)
  }

  const ensurePatient = async (patientId: number) => {
    if (patientCache[patientId]) return
    setDetailLoading(true)
    try {
      const p = await api.patient(patientId)
      setPatientCache((s) => ({ ...s, [patientId]: p }))
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Patientenakte konnte nicht geladen werden', 'error')
    } finally {
      setDetailLoading(false)
    }
  }

  const runSampleAnalysis = async () => {
    if (sampleBusy) return
    setSampleBusy(true)
    try {
      const recent = generations
        .filter((g) => g.status === 'APPROVED' && g.patientId != null && !(g.docId in sample))
        .slice(0, 12)
      const next: Record<number, boolean | null> = {}
      for (const g of recent) {
        try {
          let p = patientCache[g.patientId as number]
          if (!p) {
            p = await api.patient(g.patientId as number)
            setPatientCache((s) => ({ ...s, [g.patientId as number]: p as PatientDetail }))
          }
          const doc = p.documents.find((d) => d.id === g.docId)
          next[g.docId] = doc == null || doc.content == null ? null : doc.content !== doc.aiDraft
        } catch {
          next[g.docId] = null
        }
      }
      setSample((s) => ({ ...s, ...next }))
    } finally {
      setSampleBusy(false)
    }
  }

  if (loading) return <Skeleton lines={8} label="AI Governance Center wird geladen" />
  if (error && generations.length === 0)
    return <ErrorPanel message={error} onRetry={() => window.location.reload()} />

  const activeProvider = providers.find((p) => p.current)
  const activePrompt = prompts.find((p) => p.active) ?? prompts[0]
  const evalPass =
    evals.length !== 0
      ? Math.round(
          (evals.filter((e) => e.regressionStatus === 'PASS' || e.regressionStatus === 'ACCEPTED').length /
            evals.length) *
            100,
        )
      : null

  return (
    <>
      <div className="acc-hero">
        <h2>
          <Icon name="sparkles" /> AI Governance Center
        </h2>
        <p className="acc-muted" style={{ margin: '0 0 4px' }}>
          Kontrollierte, auditierbare, menschlich überwachte KI — jeder Entwurf wird von der KI erstellt, von
          einem Menschen geprüft und als unveränderbares Audit-Ereignis protokolliert. Keine autonomen
          klinischen Entscheidungen.
        </p>
        <div className="acc-chips">
          <span className="acc-chip">Provider: {activeProvider?.name ?? '–'}</span>
          <span className="acc-chip">Modell: {aiModels?.defaultModel ?? activeProvider?.model ?? '–'}</span>
          <span className="acc-chip">
            Prompt: {activePrompt ? `${activePrompt.name} v${activePrompt.version}` : '–'}
          </span>
          <span className="acc-chip-neutral acc-chip">{stats.pending} warten auf menschliche Prüfung</span>
        </div>
      </div>

      {error && <ErrorPanel message={error} />}

      <div className="card" style={{ marginBottom: 12 }}>
        <AiWorkflowBanner stage={stats.pending > 0 ? 1 : 4} />
      </div>

      <div className="acc-tabs" role="tablist" aria-label="AI Governance sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? undefined : 'secondary'}
            onClick={() => setTab(t.id)}
            disabled={t.id === 'detail' && !selected}
            title={t.id === 'detail' && !selected ? 'Zuerst eine Generierung auswählen' : undefined}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'dashboard' && (
        <DashboardTab
          stats={stats}
          daily={daily}
          openDocs={openDocs}
          activeProviderName={activeProvider?.name ?? null}
          defaultModel={aiModels?.defaultModel ?? null}
          activePromptLabel={activePrompt ? `${activePrompt.name} v${activePrompt.version}` : null}
          consent={consent}
          evalPass={evalPass}
          commGenerated={commEvents.filter((e) => e.action === 'COMMUNICATION_GENERATED').length}
          commSent={commEvents.filter((e) => e.action === 'COMMUNICATION_SENT').length}
          onOpenDetail={openDetail}
          generations={generations}
        />
      )}

      {tab === 'generations' && (
        <GenerationsTab
          filtered={filtered}
          total={generations.length}
          actors={actors}
          models={models}
          promptVersions={promptVersions}
          fFrom={fFrom}
          setFFrom={setFFrom}
          fTo={fTo}
          setFTo={setFTo}
          fActor={fActor}
          setFActor={setFActor}
          fPatient={fPatient}
          setFPatient={setFPatient}
          fModel={fModel}
          setFModel={setFModel}
          fStatus={fStatus}
          setFStatus={setFStatus}
          fPrompt={fPrompt}
          setFPrompt={setFPrompt}
          fQuery={fQuery}
          setFQuery={setFQuery}
          onReset={() => {
            setFFrom('')
            setFTo('')
            setFActor('ALL')
            setFPatient('')
            setFModel('ALL')
            setFStatus('ALL')
            setFPrompt('ALL')
            setFQuery('')
          }}
          onOpenDetail={openDetail}
          users={users}
        />
      )}

      {tab === 'detail' && (
        <DetailTab
          selected={selected}
          generations={generations}
          patient={selected ? (patientCache[selected.patientId] ?? null) : null}
          detailLoading={detailLoading}
          canManagePrompts={canManagePrompts}
        />
      )}

      {tab === 'approvals' && (
        <ApprovalsTab
          stats={stats}
          generations={generations}
          sample={sample}
          sampleBusy={sampleBusy}
          onRunSample={runSampleAnalysis}
          onOpenDetail={openDetail}
        />
      )}

      {tab === 'providers' && (
        <ProvidersTab
          providers={providers}
          aiModels={aiModels}
          prompts={prompts}
          consent={consent}
          canManagePrompts={canManagePrompts}
        />
      )}

      {tab === 'errors' && (
        <ErrorsTab events={events} evals={evals} providers={providers} onOpenDetail={openDetail} />
      )}

      {tab === 'config' && (
        <ConfigTab
          prompts={prompts}
          aiModels={aiModels}
          providers={providers}
          consent={consent}
          configEvents={configEvents}
          canManagePrompts={canManagePrompts}
        />
      )}
    </>
  )
}

/* ============================== DASHBOARD ============================== */

function DashboardTab(props: {
  stats: {
    total: number
    approved: number
    rejected: number
    pending: number
    fallbacks: number
    approvalRate: number | null
    medianHours: number | null
    byModel: [string, number][]
  }
  daily: [string, number][]
  openDocs: OpenDocument[]
  activeProviderName: string | null
  defaultModel: string | null
  activePromptLabel: string | null
  consent: AiConsent | null
  evalPass: number | null
  commGenerated: number
  commSent: number
  generations: Generation[]
  onOpenDetail: (patientId: number | null, docId: number) => void
}) {
  const {
    stats,
    daily,
    openDocs,
    activeProviderName,
    defaultModel,
    activePromptLabel,
    consent,
    evalPass,
    commGenerated,
    commSent,
    generations,
    onOpenDetail,
  } = props
  const maxDay = Math.max(1, ...daily.map(([, c]) => c))
  return (
    <>
      <div className="acc-kpis">
        <div className="acc-kpi">
          <h3>
            <Icon name="sparkles" size={14} /> KI-Entwürfe erstellt
          </h3>
          <div className="acc-kpi-value">{stats.total}</div>
          <div className="acc-kpi-sub">audit-korrelierte Generierungen</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="approval" size={14} /> Freigabequote
          </h3>
          <div className="acc-kpi-value">{stats.approvalRate != null ? `${stats.approvalRate}%` : '–'}</div>
          <div className="acc-kpi-sub">
            {stats.approved} freigegeben · {stats.rejected} abgelehnt
          </div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="search" size={14} /> Wartend auf Prüfung
          </h3>
          <div className="acc-kpi-value">{stats.pending}</div>
          <div className="acc-kpi-sub">menschliche Entscheidung nötig</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="audit" size={14} /> Mediane Entscheidungszeit
          </h3>
          <div className="acc-kpi-value">
            {stats.medianHours != null
              ? `${stats.medianHours < 1 ? Math.round(stats.medianHours * 60) + ' Min.' : stats.medianHours.toFixed(1) + ' Std.'}`
              : '–'}
          </div>
          <div className="acc-kpi-sub">Generierung → Entscheidung</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="x" size={14} /> Provider-Fallbacks
          </h3>
          <div className="acc-kpi-value">{stats.fallbacks}</div>
          <div className="acc-kpi-sub">automatische Mock-Fallback-Ereignisse</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="check" size={14} /> Regressions-Bestehensquote
          </h3>
          <div className="acc-kpi-value">{evalPass != null ? `${evalPass}%` : '–'}</div>
          <div className="acc-kpi-sub">Prompt-Qualitätstor</div>
        </div>
      </div>

      <div className="acc-grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Generierungen — letzte 14 Tage</h3>
          {daily.length === 0 && <p className="acc-muted">Noch keine Generierungen aufgezeichnet.</p>}
          {daily.length > 0 && (
            <div className="gov-bars" role="img" aria-label={`Generierungen pro Tag, Maximum ${maxDay}`}>
              {daily.map(([day, count]) => (
                <div key={day} className="gov-bar-wrap" title={`${day}: ${count}`}>
                  <span className="acc-muted" style={{ fontSize: 11 }}>
                    {count}
                  </span>
                  <div
                    className="gov-bar"
                    style={{ height: `${Math.max(4, Math.round((count / maxDay) * 70))}px`, width: '100%' }}
                  />
                  <span className="gov-bar-label">{day.slice(5)}</span>
                </div>
              ))}
            </div>
          )}
          <h3 style={{ marginBottom: 4 }}>Verwendung pro Modell</h3>
          {stats.byModel.length === 0 && <p className="acc-muted">–</p>}
          {stats.byModel.map(([model, count]) => (
            <div key={model} style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 6 }}>
              <span
                style={{ width: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                title={model}
              >
                <b>{model}</b>
              </span>
              <span className="acc-bar" style={{ flex: 1 }}>
                <span style={{ width: `${Math.round((count / Math.max(1, stats.total)) * 100)}%` }} />
              </span>
              <span className="acc-muted">{count}</span>
            </div>
          ))}
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Live-Konfiguration</h3>
          <dl className="meta-grid">
            <div>
              <dt>Aktiver Provider</dt>
              <dd>{activeProviderName ?? '–'}</dd>
            </div>
            <div>
              <dt>Aktives Modell</dt>
              <dd>{defaultModel ?? '–'}</dd>
            </div>
            <div>
              <dt>Prompt / Ablauf</dt>
              <dd>{activePromptLabel ?? '–'}</dd>
            </div>
            <div>
              <dt>Externe KI-Einwilligung</dt>
              <dd>{consent ? (consent.externalAiConsent ? 'Erteilt' : 'Nur lokal / Mock') : '–'}</dd>
            </div>
            <div>
              <dt>Patientenkommunikation</dt>
              <dd>
                {commGenerated} erstellt · {commSent} versendet
              </dd>
            </div>
          </dl>
          <h3 style={{ marginBottom: 4 }}>Älteste Entwürfe in Prüfung</h3>
          {openDocs.length === 0 && (
            <p className="acc-muted">Nichts in Prüfung — alle Entwürfe entschieden.</p>
          )}
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
            {openDocs.slice(0, 5).map((d) => {
              const gen = generations.find((g) => g.docId === d.id)
              return (
                <li key={d.id}>
                  <b>{d.patientName}</b>{' '}
                  <span className="acc-muted">
                    · {d.aiModel} · {formatDateTime(d.createdAt)}
                  </span>{' '}
                  {gen?.patientId != null && (
                    <button
                      className="secondary"
                      style={{ minHeight: 28, padding: '2px 10px', fontSize: 12 }}
                      onClick={() => onOpenDetail(gen.patientId, d.id)}
                    >
                      Prüfen →
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      </div>
    </>
  )
}

/* ============================== GENERATIONS ============================== */

function GenerationsTab(props: {
  filtered: Generation[]
  total: number
  actors: string[]
  models: string[]
  promptVersions: string[]
  fFrom: string
  setFFrom: (v: string) => void
  fTo: string
  setFTo: (v: string) => void
  fActor: string
  setFActor: (v: string) => void
  fPatient: string
  setFPatient: (v: string) => void
  fModel: string
  setFModel: (v: string) => void
  fStatus: 'ALL' | Generation['status']
  setFStatus: (v: 'ALL' | Generation['status']) => void
  fPrompt: string
  setFPrompt: (v: string) => void
  fQuery: string
  setFQuery: (v: string) => void
  onReset: () => void
  onOpenDetail: (patientId: number | null, docId: number) => void
  users: AdminUser[]
}) {
  const p = props
  const nameOf = (username: string) => p.users.find((u) => u.username === username)?.displayName ?? username
  return (
    <>
      <div className="acc-toolbar" role="search">
        <input
          type="search"
          aria-label="Generierungen suchen"
          placeholder="Suchen — Doku-ID, Benutzer, Modell, Prüfer …"
          value={p.fQuery}
          onChange={(e) => p.setFQuery(e.target.value)}
        />
      </div>
      <div className="filters" style={{ marginBottom: 12 }}>
        <div>
          <label htmlFor="gov-from">Von (Datum)</label>
          <input id="gov-from" type="date" value={p.fFrom} onChange={(e) => p.setFFrom(e.target.value)} />
        </div>
        <div>
          <label htmlFor="gov-to">Bis (Datum)</label>
          <input id="gov-to" type="date" value={p.fTo} onChange={(e) => p.setFTo(e.target.value)} />
        </div>
        <div>
          <label htmlFor="gov-actor">Benutzer</label>
          <select id="gov-actor" value={p.fActor} onChange={(e) => p.setFActor(e.target.value)}>
            <option value="ALL">Alle Benutzer</option>
            {p.actors.map((a) => (
              <option key={a} value={a}>
                {nameOf(a)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="gov-patient">Patienten- / Objekt-ID</label>
          <input
            id="gov-patient"
            inputMode="numeric"
            placeholder="z.B. 42"
            value={p.fPatient}
            onChange={(e) => p.setFPatient(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="gov-model">Modell</label>
          <select id="gov-model" value={p.fModel} onChange={(e) => p.setFModel(e.target.value)}>
            <option value="ALL">Alle Modelle</option>
            {p.models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="gov-status">Status</label>
          <select
            id="gov-status"
            value={p.fStatus}
            onChange={(e) => p.setFStatus(e.target.value as 'ALL' | Generation['status'])}
          >
            <option value="ALL">Alle Status</option>
            <option value="DRAFT">Entwurf — wartet auf Prüfung</option>
            <option value="APPROVED">Freigegeben</option>
            <option value="REJECTED">Abgelehnt</option>
          </select>
        </div>
        <div>
          <label htmlFor="gov-prompt">Ablauf-Version</label>
          <select id="gov-prompt" value={p.fPrompt} onChange={(e) => p.setFPrompt(e.target.value)}>
            <option value="ALL">Alle Versionen</option>
            {p.promptVersions.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div style={{ alignSelf: 'end' }}>
          <button className="secondary" onClick={p.onReset}>
            Filter zurücksetzen
          </button>
        </div>
      </div>
      <p className="acc-muted">
        {p.filtered.length} / {p.total} Generierungen (jede Zeile = ein KI-Entwurfs-Lebenszyklus).
      </p>
      {p.filtered.length === 0 && (
        <EmptyState
          title="Keine Treffer"
          hint="Datum, Benutzer, Modell, Status oder Ablauf-Filter anpassen."
          icon="sparkles"
        />
      )}
      <div className="table-scroll">
        {p.filtered.length > 0 && (
          <table aria-label="KI-Generierungsverlauf">
            <thead>
              <tr>
                <th>Generierung</th>
                <th>Erstellt</th>
                <th>Modell</th>
                <th>Ablauf</th>
                <th>Status</th>
                <th>Prüfer</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {p.filtered.slice(0, 200).map((g) => (
                <tr key={g.docId}>
                  <td>
                    <b>Doku #{g.docId}</b>
                    <div className="acc-muted">
                      von {nameOf(g.creator)}
                      {g.patientId != null ? ` · Patient #${g.patientId}` : ''}
                      {g.fallback ? ' · Fallback' : ''}
                    </div>
                  </td>
                  <td className="acc-muted">{formatDateTime(g.createdAt)}</td>
                  <td>{g.model ?? '–'}</td>
                  <td className="acc-muted">{g.promptVersion ?? '–'}</td>
                  <td>
                    <StatusBadge status={g.status} />
                  </td>
                  <td>
                    {g.approvedBy ? (
                      nameOf(g.approvedBy)
                    ) : g.rejectedBy ? (
                      nameOf(g.rejectedBy)
                    ) : (
                      <span className="acc-muted">– ausstehend –</span>
                    )}
                  </td>
                  <td>
                    <button
                      className="secondary"
                      style={{ minHeight: 30, padding: '3px 10px', fontSize: 12 }}
                      onClick={() => p.onOpenDetail(g.patientId, g.docId)}
                    >
                      Prüfen →
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {p.filtered.length > 200 && (
        <p className="acc-muted">Erste 200 werden gezeigt — Filter einengen für mehr.</p>
      )}
    </>
  )
}

function StatusBadge({ status }: { status: Generation['status'] }) {
  if (status === 'APPROVED') return <span className="badge approved">Freigegeben</span>
  if (status === 'REJECTED') return <span className="badge rejected">Abgelehnt</span>
  return <span className="badge pending">Entwurf — Prüfung ausstehend</span>
}

/* ============================== DETAIL ============================== */

function DetailTab({
  selected,
  generations,
  patient,
  detailLoading,
  canManagePrompts,
}: {
  selected: { patientId: number; docId: number } | null
  generations: Generation[]
  patient: PatientDetail | null
  detailLoading: boolean
  canManagePrompts: boolean
}) {
  if (!selected)
    return (
      <EmptyState
        title="Keine Generierung ausgewählt"
        hint="Zuerst eine Zeile im Generierungsverlauf wählen."
        icon="search"
      />
    )
  const gen = generations.find((g) => g.docId === selected.docId)
  const doc: Document | undefined = patient?.documents.find((d) => d.id === selected.docId)
  const stage = !gen ? 1 : gen.status === 'APPROVED' ? 4 : gen.status === 'REJECTED' ? 2 : 1
  const edited = doc?.content != null && doc.content !== doc.aiDraft
  const reviewer = doc?.approvedBy ?? gen?.approvedBy ?? gen?.rejectedBy ?? null

  return (
    <>
      <div className="card" style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <b style={{ fontSize: 17 }}>Generierung — Dokumentation #{selected.docId}</b>
          {gen && <StatusBadge status={gen.status} />}
          {gen?.fallback && (
            <span
              className="badge rejected"
              title="Der externe Provider ist ausgefallen; stattdessen wurde der Mock-Provider verwendet"
            >
              Fallback verwendet
            </span>
          )}
          <span style={{ marginLeft: 'auto' }} className="acc-muted">
            {patient
              ? `${patient.firstName} ${patient.lastName} (Patient #${patient.id})`
              : `Patient #${selected.patientId}`}
          </span>
        </div>
        <div style={{ marginTop: 8 }}>
          <AiWorkflowBanner stage={stage} compact />
        </div>
      </div>

      {reviewer && (
        <div className="gov-reviewer" role="note" aria-label="Menschlicher Prüfer">
          <Avatar name={reviewer} size={36} />
          <div>
            <b>Menschliche Entscheidung von {reviewer}</b>
            <div className="acc-muted">
              {gen?.status === 'APPROVED'
                ? `Freigegeben ${gen.approvedAt ? formatDateTime(gen.approvedAt) : ''}${edited ? ' — mit menschlichen Bearbeitungen' : ' — unverändert übernommen'}`
                : gen?.status === 'REJECTED'
                  ? `Abgelehnt ${gen.rejectedAt ? formatDateTime(gen.rejectedAt) : ''} — nie klinisch verwendet`
                  : 'Prüfung noch ausstehend — dieser Entwurf darf nicht klinisch verwendet werden'}
            </div>
          </div>
          {gen?.status === 'APPROVED' && <span className="badge approved">verantwortlich: {reviewer}</span>}
        </div>
      )}
      {(!reviewer || gen?.status === 'DRAFT') && (
        <div className="error" role="note" style={{ marginBottom: 12 }}>
          Noch keine menschliche Entscheidung — dieser KI-Entwurf ist <b>nicht freigegeben</b> und darf nicht
          klinisch verwendet werden.
        </div>
      )}

      <div className="acc-grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Lebenszyklus (audit-korreliert)</h3>
          {detailLoading && <Skeleton lines={4} label="Patientenakte wird geladen" />}
          <ul className="gov-timeline">
            {gen && (
              <li>
                <span className="gov-rail" aria-hidden="true">
                  <span className="gov-rail-dot gov-rail-dot-ai" />
                  <span className="gov-rail-line" />
                </span>
                <div>
                  <b>1 · KI-Entwurf erstellt</b>
                  <div className="acc-muted">
                    {formatDateTime(gen.createdAt)} · von {gen.creator} · Modell {gen.model ?? '–'} · Ablauf{' '}
                    {gen.promptVersion ?? '–'}
                  </div>
                </div>
              </li>
            )}
            {gen?.fallback && (
              <li>
                <span className="gov-rail" aria-hidden="true">
                  <span className="gov-rail-dot gov-rail-dot-bad" />
                  <span className="gov-rail-line" />
                </span>
                <div>
                  <b>Provider-Ausfall — automatischer Fallback</b>
                  <div className="acc-muted">
                    {gen.fallbackAt ? formatDateTime(gen.fallbackAt) : ''} · externer Provider nicht
                    erreichbar, Mock-Entwurf verwendet und markiert
                  </div>
                </div>
              </li>
            )}
            <li>
              <span className="gov-rail" aria-hidden="true">
                <span
                  className={`gov-rail-dot ${gen?.status === 'DRAFT' ? 'gov-rail-dot-warn' : gen?.status === 'APPROVED' ? 'gov-rail-dot-ok' : 'gov-rail-dot-bad'}`}
                />
                <span className="gov-rail-line" />
              </span>
              <div>
                <b>
                  2 · Menschliche Prüfung{' '}
                  {gen?.status === 'DRAFT' ? '— ausstehend' : `— entschieden von ${reviewer ?? '–'}`}
                </b>
                <div className="acc-muted">
                  {gen?.status === 'APPROVED'
                    ? `Vom Prüfer bearbeitet: ${edited ? 'ja' : 'nein (unverändert übernommen)'}`
                    : gen?.status === 'REJECTED'
                      ? 'Abgelehnt — von klinischer Verwendung ausgeschlossen'
                      : 'Nur der zuständige Therapeut oder ein Admin darf entscheiden (Owner-Prüfung erzwungen)'}
                </div>
              </div>
            </li>
            {gen?.status === 'APPROVED' && (
              <li>
                <span className="gov-rail" aria-hidden="true">
                  <span className="gov-rail-dot gov-rail-dot-ok" />
                  <span className="gov-rail-line" />
                </span>
                <div>
                  <b>3 · Für klinische Verwendung freigegeben</b>
                  <div className="acc-muted">
                    {gen.approvedAt ? formatDateTime(gen.approvedAt) : ''} · verantwortlich: {reviewer}
                  </div>
                </div>
              </li>
            )}
            <li>
              <span className="gov-rail" aria-hidden="true">
                <span className="gov-rail-dot gov-rail-dot-ok" />
              </span>
              <div>
                <b>4 · Audit-Ereignisse protokolliert (append-only)</b>
                <div className="acc-muted">
                  AI_DOCUMENT_GENERATED{gen?.fallback ? ' · AI_FALLBACK_USED' : ''}
                  {gen?.status === 'APPROVED' ? ' · DOCUMENT_APPROVED' : ''}
                  {gen?.status === 'REJECTED' ? ' · DOCUMENT_REJECTED' : ''} — unveränderbar,
                  organisationsbezogen
                </div>
              </div>
            </li>
          </ul>
        </div>

        <div className="card">
          <h3 style={{ marginTop: 0 }}>Herkunft</h3>
          <dl className="meta-grid">
            <div>
              <dt>Von KI erstellt</dt>
              <dd>Ja — immer ein Entwurf, niemals eine Entscheidung</dd>
            </div>
            <div>
              <dt>Erstellungszeitpunkt</dt>
              <dd>{gen ? formatDateTime(gen.createdAt) : '–'}</dd>
            </div>
            <div>
              <dt>Modell / Provider</dt>
              <dd>{doc ? `${doc.aiProvider} / ${doc.aiModel}` : (gen?.model ?? '–')}</dd>
            </div>
            <div>
              <dt>Ablauf- / Prompt-Version</dt>
              <dd>{doc?.promptVersion ?? gen?.promptVersion ?? '–'}</dd>
            </div>
            <div>
              <dt>Freigabestatus</dt>
              <dd>{gen ? documentStatusLabel(gen.status) : '–'}</dd>
            </div>
            <div>
              <dt>Prüfender Benutzer</dt>
              <dd>{reviewer ?? '– ausstehend –'}</dd>
            </div>
            <div>
              <dt>Angefordert von</dt>
              <dd>{gen?.creator ?? '–'}</dd>
            </div>
            <div>
              <dt>Patient / Objekt</dt>
              <dd>
                #{selected.patientId} · Dokumentation #{selected.docId}
              </dd>
            </div>
          </dl>
          <p className="gov-note">
            Prompt-Inhalte sind vertraulich und{' '}
            {canManagePrompts
              ? 'für Sie unter Prompt-Versionen sichtbar.'
              : 'für Ihre Rolle verborgen — nur das Versionslabel wird gezeigt.'}{' '}
            {canManagePrompts && (
              <Link className="link-btn" to="/admin/prompts">
                Prompt-Versionen öffnen →
              </Link>
            )}
          </p>
          <p>
            <Link className="link-btn" to={`/patients/${selected.patientId}`}>
              Patientenakte öffnen →
            </Link>
          </p>
        </div>
      </div>

      {doc && (
        <div className="card" style={{ marginTop: 12 }}>
          <h3 style={{ marginTop: 0 }}>Geprüfter Inhalt</h3>
          <DocCompare draft={doc.content ?? doc.aiDraft} source={doc.sourceNotes} />
        </div>
      )}
      {!doc && !detailLoading && (
        <p className="acc-muted">
          Dokumentinhalt nicht verfügbar (Entwurf älter als die Aufbewahrung oder Zugriff entzogen).
        </p>
      )}
    </>
  )
}

/* ============================== APPROVALS ============================== */

function ApprovalsTab({
  stats,
  generations,
  sample,
  sampleBusy,
  onRunSample,
  onOpenDetail,
}: {
  stats: {
    total: number
    approved: number
    rejected: number
    pending: number
    approvalRate: number | null
    medianHours: number | null
    reviewers: [string, { approved: number; rejected: number }][]
  }
  generations: Generation[]
  sample: Record<number, boolean | null>
  sampleBusy: boolean
  onRunSample: () => void
  onOpenDetail: (patientId: number | null, docId: number) => void
}) {
  const sampleVals = Object.values(sample)
  const edited = sampleVals.filter((v) => v === true).length
  const accepted = sampleVals.filter((v) => v === false).length
  const unknown = sampleVals.filter((v) => v == null).length
  return (
    <>
      <div className="acc-kpis">
        <div className="acc-kpi">
          <h3>
            <Icon name="approval" size={14} /> Freigegeben
          </h3>
          <div className="acc-kpi-value">{stats.approved}</div>
          <div className="acc-kpi-sub">
            {stats.approvalRate != null ? `${stats.approvalRate}% aller Generierungen` : ''}
          </div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="x" size={14} /> Abgelehnt
          </h3>
          <div className="acc-kpi-value">{stats.rejected}</div>
          <div className="acc-kpi-sub">nie klinisch verwendet</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="search" size={14} /> Ausstehend
          </h3>
          <div className="acc-kpi-value">{stats.pending}</div>
          <div className="acc-kpi-sub">noch nicht verwenden</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="audit" size={14} /> Mediane Entscheidungszeit
          </h3>
          <div className="acc-kpi-value">
            {stats.medianHours != null
              ? `${stats.medianHours < 1 ? Math.round(stats.medianHours * 60) + ' Min.' : stats.medianHours.toFixed(1) + ' Std.'}`
              : '–'}
          </div>
          <div className="acc-kpi-sub">Generierung → menschliche Entscheidung</div>
        </div>
      </div>

      <div className="acc-grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Prüferaktivität (menschliche Verantwortung)</h3>
          {stats.reviewers.length === 0 && (
            <p className="acc-muted">Noch keine Entscheidungen aufgezeichnet.</p>
          )}
          {stats.reviewers.map(([name, r]) => (
            <div key={name} style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 6 }}>
              <Avatar name={name} size={26} />
              <span
                style={{ width: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
              >
                <b>{name}</b>
              </span>
              <span className="acc-chip">{r.approved} freigegeben</span>
              {r.rejected > 0 && <span className="acc-chip-warn acc-chip">{r.rejected} abgelehnt</span>}
            </div>
          ))}
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Bearbeitet vs. übernommen (Stichprobe)</h3>
          <p className="acc-muted">
            Ob Prüfer den KI-Text ändern, ist nur pro Dokument sichtbar. Dies analysiert die 12 neuesten
            Freigaben.
          </p>
          <div className="acc-chips" style={{ marginBottom: 8 }}>
            <span className="acc-chip">{edited} menschlich bearbeitet</span>
            <span className="acc-chip-neutral acc-chip">{accepted} unverändert übernommen</span>
            {unknown > 0 && <span className="acc-chip-neutral acc-chip">{unknown} unbekannt</span>}
          </div>
          <button className="secondary" disabled={sampleBusy} onClick={onRunSample}>
            {sampleBusy
              ? 'Analysiert …'
              : sampleVals.length
                ? 'Stichprobe erneut analysieren'
                : 'Stichprobe analysieren'}
          </button>
          {stats.pending > 0 && (
            <>
              <h3 style={{ marginBottom: 4 }}>Offene Prüfschlange</h3>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
                {generations
                  .filter((g) => g.status === 'DRAFT')
                  .slice(0, 8)
                  .map((g) => (
                    <li key={g.docId}>
                      Doku #{g.docId}{' '}
                      <span className="acc-muted">
                        · {g.model ?? '–'} · {formatDateTime(g.createdAt)}
                      </span>{' '}
                      <button
                        className="secondary"
                        style={{ minHeight: 26, padding: '1px 8px', fontSize: 12 }}
                        onClick={() => onOpenDetail(g.patientId, g.docId)}
                      >
                        Prüfen →
                      </button>
                    </li>
                  ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </>
  )
}

/* ============================== PROVIDERS ============================== */

function ProvidersTab({
  providers,
  aiModels,
  prompts,
  consent,
  canManagePrompts,
}: {
  providers: ProviderEntry[]
  aiModels: AiModels | null
  prompts: PromptEntry[]
  consent: AiConsent | null
  canManagePrompts: boolean
}) {
  const active = providers.find((p) => p.current)
  return (
    <>
      <div className="acc-kpis">
        <div className="acc-kpi">
          <h3>
            <Icon name="sparkles" size={14} /> Aktiver Provider
          </h3>
          <div className="acc-kpi-value" style={{ fontSize: 20 }}>
            {active?.name ?? '–'}
          </div>
          <div className="acc-kpi-sub">{active?.model ?? aiModels?.defaultModel ?? ''}</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="check" size={14} /> Provider aktiv
          </h3>
          <div className="acc-kpi-value">
            {providers.filter((p) => p.active).length}/{providers.length}
          </div>
          <div className="acc-kpi-sub">konfigurierte Provider</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="doc" size={14} /> Prompt-Versionen
          </h3>
          <div className="acc-kpi-value">{prompts.length}</div>
          <div className="acc-kpi-sub">{prompts.filter((p) => p.active).length} aktiver Ablauf</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="shield" size={14} /> Externe KI
          </h3>
          <div className="acc-kpi-value" style={{ fontSize: 20 }}>
            {consent ? (consent.externalAiConsent ? 'Erlaubt' : 'Blockiert') : '–'}
          </div>
          <div className="acc-kpi-sub">
            {consent ? `Pseudonymisierung: ${consent.pseudonymizationMode}` : ''}
          </div>
        </div>
      </div>
      <div className="acc-grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Modellkonfiguration</h3>
          {providers.length === 0 && (
            <p className="acc-muted">Keine Provider-Daten (erfordert KI-Berechtigungen).</p>
          )}
          <div className="table-scroll">
            {providers.length > 0 && (
              <table aria-label="KI-Provider">
                <thead>
                  <tr>
                    <th>Provider</th>
                    <th>Modell</th>
                    <th>Aktiv</th>
                    <th>Ausgewählt</th>
                    <th>Hinweis</th>
                  </tr>
                </thead>
                <tbody>
                  {providers.map((prov) => (
                    <tr key={prov.id}>
                      <td>
                        <b>{prov.name}</b>
                      </td>
                      <td className="acc-muted">{prov.model ?? '–'}</td>
                      <td>{prov.active ? 'Ja' : 'Nein'}</td>
                      <td>{prov.current ? <span className="badge approved">ausgewählt</span> : '–'}</td>
                      <td>{prov.warning ? <span className="badge rejected">⚠ {prov.warning}</span> : '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {aiModels && (
            <p className="acc-muted">
              Standardmodell: {aiModels.defaultModel} · {aiModels.models.length} Modelle verfügbar · aktiver
              Provider: {aiModels.activeProvider}
            </p>
          )}
          <div className="row">
            <Link className="link-btn" to="/admin/providers">
              Provider verwalten →
            </Link>
            <Link className="link-btn" to="/admin/evaluations">
              Regression &amp; Tests →
            </Link>
          </div>
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Prompt- / Ablauf-Versionen</h3>
          <p className="acc-muted">
            Versionslabels sind für die Aufsicht sichtbar. Prompt-Inhalte bleiben vertraulich
            {canManagePrompts
              ? ' — Sie können sie unter Prompt-Versionen öffnen.'
              : ' und sind für Ihre Rolle verborgen.'}
          </p>
          {prompts.length === 0 && (
            <p className="acc-muted">Keine Prompt-Daten (erfordert AI_PROMPT_MANAGE).</p>
          )}
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
            {prompts.map((pr) => (
              <li key={pr.id}>
                {pr.name} <span className="acc-muted">· v{pr.version}</span>{' '}
                {pr.active && <span className="badge approved">aktiver Ablauf</span>}
              </li>
            ))}
          </ul>
          {canManagePrompts && (
            <p>
              <Link className="link-btn" to="/admin/prompts">
                Prompt-Versionen öffnen →
              </Link>
            </p>
          )}
        </div>
      </div>
    </>
  )
}

/* ============================== ERRORS ============================== */

function ErrorsTab({
  events,
  evals,
  providers,
  onOpenDetail,
}: {
  events: AuditEntry[]
  evals: PromptEvaluation[]
  providers: ProviderEntry[]
  onOpenDetail: (patientId: number | null, docId: number) => void
}) {
  const fallbacks = events.filter((e) => e.action === 'AI_FALLBACK_USED')
  const failedEvals = evals.filter(
    (e) => e.regressionStatus != null && e.regressionStatus !== 'PASS' && e.regressionStatus !== 'ACCEPTED',
  )
  const warnings = providers.filter((prov) => prov.warning)
  return (
    <>
      <div className="acc-kpis">
        <div className="acc-kpi">
          <h3>
            <Icon name="x" size={14} /> Provider-Fallbacks
          </h3>
          <div className="acc-kpi-value">{fallbacks.length}</div>
          <div className="acc-kpi-sub">extern → Mock, immer auditiert</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="doc" size={14} /> Fehlgeschlagene Evaluierungen
          </h3>
          <div className="acc-kpi-value">{failedEvals.length}</div>
          <div className="acc-kpi-sub">von {evals.length} Regressionsergebnissen</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="shield" size={14} /> Provider-Warnungen
          </h3>
          <div className="acc-kpi-value">{warnings.length}</div>
          <div className="acc-kpi-sub">Konfigurationszustand</div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 12 }}>
        <h3 style={{ marginTop: 0 }}>Fallback-Ereignisse (KI-Fehler mit automatischer Eindämmung)</h3>
        {fallbacks.length === 0 && (
          <p className="acc-muted">
            Keine Provider-Ausfälle aufgezeichnet — externe KI hat alle Generierungen im Zeitraum bedient.
          </p>
        )}
        {fallbacks.length > 0 && (
          <div className="table-scroll">
            <table aria-label="KI-Fallback-Ereignisse">
              <thead>
                <tr>
                  <th>Zeitpunkt</th>
                  <th>Generierung</th>
                  <th>Angefordert von</th>
                  <th>Detail</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {fallbacks.slice(0, 50).map((e) => (
                  <tr key={e.id}>
                    <td className="acc-muted">{formatDateTime(e.createdAt)}</td>
                    <td>
                      <b>Doku #{e.entityId}</b>
                      <div className="acc-muted">Patient #{e.patientId ?? '–'}</div>
                    </td>
                    <td>{e.actor}</td>
                    <td className="acc-muted">{e.detail}</td>
                    <td>
                      {e.entityId != null && (
                        <button
                          className="secondary"
                          style={{ minHeight: 30, padding: '3px 10px', fontSize: 12 }}
                          onClick={() => onOpenDetail(e.patientId, e.entityId as number)}
                        >
                          Prüfen →
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="acc-grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Regressions-Fehler (Prompt-Qualität)</h3>
          {failedEvals.length === 0 && (
            <p className="acc-muted">Keine fehlgeschlagenen Evaluierungen im Zeitraum.</p>
          )}
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
            {failedEvals.slice(0, 10).map((e) => (
              <li key={e.id}>
                {e.title ?? e.testKey}{' '}
                <span className="acc-muted">
                  · {e.model ?? '–'} · {e.regressionStatus}
                </span>
              </li>
            ))}
          </ul>
          <p>
            <Link className="link-btn" to="/admin/evaluations">
              Regression &amp; Tests öffnen →
            </Link>
          </p>
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Telemetrie-Verfügbarkeit</h3>
          <table className="gov-availability" aria-label="KI-Telemetrie-Verfügbarkeit">
            <thead>
              <tr>
                <th>Signal</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Generierungs- + Entscheidungszeitpunkte</td>
                <td>
                  <span className="badge approved">erfasst</span>
                </td>
              </tr>
              <tr>
                <td>Modell / Provider / Ablauf-Version</td>
                <td>
                  <span className="badge approved">erfasst</span>
                </td>
              </tr>
              <tr>
                <td>Prüfer + Freigabestatus</td>
                <td>
                  <span className="badge approved">erfasst</span>
                </td>
              </tr>
              <tr>
                <td>Provider-Ausfälle (Fallback-Ereignisse)</td>
                <td>
                  <span className="badge approved">erfasst</span>
                </td>
              </tr>
              <tr>
                <td>Latenz pro Anfrage</td>
                <td>
                  <span className="badge">nicht instrumentiert</span>
                </td>
              </tr>
              <tr>
                <td>Token-Anzahl / Kosten</td>
                <td>
                  <span className="badge">nicht instrumentiert</span>
                </td>
              </tr>
            </tbody>
          </table>
          <p className="gov-note">
            Latenz, Tokens und Kosten werden vom Backend nicht aufgezeichnet (AiResult trägt nur
            Provider/Modell/Inhalt). Entscheidungen über Kontingente oder Abrechnung brauchen zuerst
            Backend-Instrumentierung — die Governance-Ansicht zeigt sie dann an.
          </p>
        </div>
      </div>
    </>
  )
}

/* ============================== CONFIG ============================== */

function ConfigTab({
  prompts,
  aiModels,
  providers,
  consent,
  configEvents,
  canManagePrompts,
}: {
  prompts: PromptEntry[]
  aiModels: AiModels | null
  providers: ProviderEntry[]
  consent: AiConsent | null
  configEvents: AuditEntry[]
  canManagePrompts: boolean
}) {
  const active = providers.find((p) => p.current)
  return (
    <>
      <div className="card" style={{ marginBottom: 12 }}>
        <h3 style={{ marginTop: 0 }}>Gesteuerter Ablauf</h3>
        <AiWorkflowBanner stage={4} />
      </div>
      <div className="acc-grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Aktive Konfiguration</h3>
          <dl className="meta-grid">
            <div>
              <dt>Provider</dt>
              <dd>
                {active?.name ?? '–'} {active?.model ? `(${active.model})` : ''}
              </dd>
            </div>
            <div>
              <dt>Standardmodell</dt>
              <dd>{aiModels?.defaultModel ?? '–'}</dd>
            </div>
            <div>
              <dt>Verfügbare Modelle</dt>
              <dd>{aiModels ? aiModels.models.join(', ') : '–'}</dd>
            </div>
            <div>
              <dt>Aktiver Prompt-Ablauf</dt>
              <dd>
                {prompts
                  .filter((p) => p.active)
                  .map((p) => `${p.name} v${p.version}`)
                  .join(', ') || '–'}
              </dd>
            </div>
            <div>
              <dt>Externe KI-Einwilligung</dt>
              <dd>
                {consent
                  ? consent.externalAiConsent
                    ? `Erteilt (${consent.pseudonymizationMode})`
                    : 'Nicht erteilt — nur Mock'
                  : '–'}
              </dd>
            </div>
            <div>
              <dt>Datenresidenz</dt>
              <dd>{consent?.dataResidencyNote ?? '–'}</dd>
            </div>
          </dl>
          <div className="row">
            <Link className="link-btn" to="/admin/providers">
              Provider →
            </Link>
            {canManagePrompts && (
              <Link className="link-btn" to="/admin/prompts">
                Prompt-Versionen →
              </Link>
            )}
            <Link className="link-btn" to="/admin/consent">
              Datenschutz →
            </Link>
          </div>
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Leitplanken (nicht verhandelbar)</h3>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
            <li>
              <b>Mensch entscheidet:</b> Die KI erstellt nur Entwürfe; klinische Verwendung erfordert
              menschliche Freigabe (Owner-Prüfung erzwungen).
            </li>
            <li>
              <b>Keine autonomen Entscheidungen:</b> Kein Endpunkt handelt klinisch ohne aufgezeichnete
              menschliche Entscheidung.
            </li>
            <li>
              <b>Prompt-Vertraulichkeit:</b> Master-Prompt-Inhalte nur mit AI_PROMPT_MANAGE sichtbar — nie für
              Therapeuten.
            </li>
            <li>
              <b>Einwilligungstor:</b> Externe Provider ohne Organisations-Einwilligung blockiert (403);
              Fallback wird auditiert.
            </li>
            <li>
              <b>Append-only-Audit:</b> KI-Ereignisse können weder bearbeitet noch gelöscht werden (PUT/DELETE
              liefern 405).
            </li>
            <li>
              <b>Ablehnung ist endgültig:</b> Abgelehnte Entwürfe sind von klinischer Verwendung
              ausgeschlossen.
            </li>
          </ul>
          <h3 style={{ marginBottom: 4 }}>Neueste Konfigurationsänderungen</h3>
          {configEvents.length === 0 && (
            <p className="acc-muted">Keine KI-Konfigurationsänderungen aufgezeichnet.</p>
          )}
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13 }}>
            {configEvents.slice(0, 8).map((e) => (
              <li key={e.id}>
                {auditActionLabel(e.action)}{' '}
                <span className="acc-muted">
                  · {e.actor} · {formatDateTime(e.createdAt)}
                  {e.model ? ` · ${e.model}` : ''}
                  {e.promptVersion ? ` · ${e.promptVersion}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  )
}
