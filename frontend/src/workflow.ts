import type {
  AuditEntry,
  Communication,
  DashboardAppointment,
  OpenDocument,
  TherapistAuditEntry,
} from './types'
import { t } from './i18n'

/**
 * Workflow & Task Management — pure derivation layer (no backend task entity).
 *
 * Tasks are honest projections of existing JT Health entities and audit events:
 * appointments, open AI drafts, communications, approvals, rejections and
 * fallbacks. Nothing is invented: every task links to the real page where the
 * underlying action happens, and completing that action removes the task on
 * the next load. Priorities and overdue states follow documented rules below.
 */

/** Review SLA for open AI drafts: older drafts become overdue review tasks. */
export const REVIEW_SLA_HOURS = 48

export const STAGES = [
  'Erstellt',
  'Zugewiesen',
  'In Arbeit',
  'Wartend auf Prüfung',
  'Freigegeben',
  'Abgeschlossen',
] as const

export type StageIndex = 0 | 1 | 2 | 3 | 4 | 5

export type TaskPriority = 'high' | 'medium' | 'normal'

export type TaskKind =
  | 'review-draft'
  | 'rework-draft'
  | 'verify-draft'
  | 'review-comm'
  | 'send-comm'
  | 'appointment'
  | 'overdue-appointment'

export const KIND_LABEL: Record<TaskKind, string> = {
  'review-draft': 'Entwurf prüfen',
  'rework-draft': 'Entwurf überarbeiten',
  'verify-draft': 'Entwurf verifizieren',
  'review-comm': 'Kommunikation prüfen',
  'send-comm': 'Kommunikation versenden',
  appointment: 'Termin',
  'overdue-appointment': 'Überfälliger Termin',
}

const STAGE_KEYS = [
  'work.stage.created',
  'work.stage.assigned',
  'work.stage.inProgress',
  'work.stage.review',
  'work.stage.approved',
  'work.stage.done',
] as const

const KIND_KEYS: Record<TaskKind, string> = {
  'review-draft': 'work.kind.reviewDraft',
  'rework-draft': 'work.kind.rework',
  'verify-draft': 'work.kind.verify',
  'review-comm': 'work.kind.reviewComm',
  'send-comm': 'work.kind.sendComm',
  appointment: 'work.kind.appointment',
  'overdue-appointment': 'work.kind.overdueAppt',
}

/** Localized stage label for the UI (falls back to the German constant). */
export function stageLabel(index: StageIndex): string {
  return t(STAGE_KEYS[index] ?? 'work.stage.created')
}

/** Localized task-kind label for the UI. */
export function kindLabel(kind: TaskKind): string {
  return t(KIND_KEYS[kind])
}

export interface WorkTask {
  id: string
  kind: TaskKind
  title: string
  detail: string
  patientId: number | null
  patientName: string | null
  refId: number | null
  actor: string | null
  /** Who should act; null = practice pool (claimable by anyone permitted). */
  assignee: string | null
  createdAt: string
  dueAt: string | null
  stage: StageIndex
  overdue: boolean
  priority: TaskPriority
  actionTo: string
  actionLabel: string
}

export interface CompletedItem {
  id: string
  title: string
  detail: string
  at: string
  actor: string | null
  patientRef: string | null
}

function hoursBetween(a: string, b: string): number {
  return (new Date(b).getTime() - new Date(a).getTime()) / 3_600_000
}

function isoPlusHours(iso: string, hours: number): string {
  return new Date(new Date(iso).getTime() + hours * 3_600_000).toISOString()
}

/** Priority from due date: overdue → high, due within 24h → medium, else normal. */
export function priorityFor(dueAt: string | null, now: string, overdue: boolean): TaskPriority {
  if (overdue) return 'high'
  if (!dueAt) return 'normal'
  return hoursBetween(now, dueAt) <= 24 ? 'medium' : 'normal'
}

/**
 * Open AI drafts → review tasks (stage: Awaiting Review).
 * Due = created + REVIEW_SLA_HOURS; overdue past the SLA.
 */
export function tasksFromOpenDocuments(docs: OpenDocument[], now: string): WorkTask[] {
  return docs
    .filter((d) => d.status === 'DRAFT')
    .map((d) => {
      const dueAt = isoPlusHours(d.createdAt, REVIEW_SLA_HOURS)
      const overdue = new Date(now).getTime() > new Date(dueAt).getTime()
      return {
        id: `draft-${d.id}`,
        kind: 'review-draft' as TaskKind,
        title: `KI-Entwurf für ${d.patientName} prüfen`,
        detail: `${d.aiProvider}/${d.aiModel} · erstellt ${d.createdAt.slice(0, 10)} · menschliche Freigabe erforderlich`,
        patientId: d.patientId,
        patientName: d.patientName,
        refId: d.id,
        actor: null,
        assignee: null,
        createdAt: d.createdAt,
        dueAt,
        stage: 3 as StageIndex,
        overdue,
        priority: priorityFor(dueAt, now, overdue),
        actionTo: `/patients/${d.patientId}`,
        actionLabel: 'Entwurf prüfen',
      }
    })
}

/**
 * Appointments → tasks. Upcoming ones are assigned work; past ones are overdue
 * (review & reschedule) until a newer appointment exists for the patient.
 */
export function tasksFromAppointments(appts: DashboardAppointment[], now: string): WorkTask[] {
  const nowMs = new Date(now).getTime()
  return appts.map((a) => {
    const overdue = new Date(a.occursAt).getTime() < nowMs - 60_000
    return {
      id: `appt-${a.id}`,
      kind: (overdue ? 'overdue-appointment' : 'appointment') as TaskKind,
      title: `${overdue ? 'Überfälliger Termin mit' : 'Termin mit'} ${a.patientName}`,
      detail: `${a.reason ?? 'Kein Grund angegeben'} · ${a.occursAt.slice(0, 16).replace('T', ' ')}`,
      patientId: a.patientId,
      patientName: a.patientName,
      refId: a.id,
      actor: null,
      assignee: null,
      createdAt: a.occursAt,
      dueAt: a.occursAt,
      stage: 1 as StageIndex,
      overdue,
      priority: priorityFor(a.occursAt, now, overdue),
      actionTo: `/patients/${a.patientId}`,
      actionLabel: overdue ? 'Prüfen & neu planen' : 'Patient öffnen',
    }
  })
}

/**
 * Communications from audit pairs: GENERATED without SENT → review/send task.
 * Rejected documents → rework tasks. Fallbacks → verify tasks.
 */
export function tasksFromAudit(events: AuditEntry[], now: string): WorkTask[] {
  const tasks: WorkTask[] = []
  const byEntity = new Map<string, AuditEntry[]>()
  for (const e of events) {
    if (e.entityId == null) continue
    const key = `${e.entityType ?? '?'}#${e.entityId}`
    const list = byEntity.get(key) ?? []
    list.push(e)
    byEntity.set(key, list)
  }
  for (const [key, list] of byEntity) {
    const [type, rawId] = key.split('#')
    const id = Number(rawId)
    if (type === 'COMMUNICATION') {
      const gen = list.find((e) => e.action === 'COMMUNICATION_GENERATED')
      const sent = list.find((e) => e.action === 'COMMUNICATION_SENT')
      if (gen && !sent && gen.patientId != null) {
        const dueAt = isoPlusHours(gen.createdAt, REVIEW_SLA_HOURS)
        const overdue = new Date(now).getTime() > new Date(dueAt).getTime()
        tasks.push({
          id: `comm-${id}`,
          kind: 'review-comm',
          title: `Patienteninformation #${id} prüfen`,
          detail: `Entwurf von ${gen.actor} · erstellt ${gen.createdAt.slice(0, 10)}`,
          patientId: gen.patientId,
          patientName: null,
          refId: id,
          actor: gen.actor,
          assignee: null,
          createdAt: gen.createdAt,
          dueAt,
          stage: 3,
          overdue,
          priority: priorityFor(dueAt, now, overdue),
          actionTo: `/patients/${gen.patientId}`,
          actionLabel: 'Prüfen & versenden',
        })
      }
    }
    if (type === 'DOCUMENTATION') {
      const rejected = list.find((e) => e.action === 'DOCUMENT_REJECTED')
      const approved = list.find((e) => e.action === 'DOCUMENT_APPROVED')
      const fallback = list.find((e) => e.action === 'AI_FALLBACK_USED')
      const gen = list.find((e) => e.action === 'AI_DOCUMENT_GENERATED')
      if (rejected && !approved && rejected.patientId != null) {
        tasks.push({
          id: `rework-${id}`,
          kind: 'rework-draft',
          title: `Abgelehnten Entwurf #${id} überarbeiten`,
          detail: `Abgelehnt von ${rejected.actor} · nie klinisch verwendet — korrigierten Entwurf erstellen`,
          patientId: rejected.patientId,
          patientName: null,
          refId: id,
          actor: rejected.actor,
          assignee: null,
          createdAt: rejected.createdAt,
          dueAt: null,
          stage: 2,
          overdue: false,
          priority: 'medium',
          actionTo: `/patients/${rejected.patientId}`,
          actionLabel: 'Entwurf überarbeiten',
        })
      }
      if (fallback && !approved && gen && gen.patientId != null) {
        tasks.push({
          id: `verify-${id}`,
          kind: 'verify-draft',
          title: `Fallback-Entwurf #${id} verifizieren`,
          detail: `Externer Provider ausgefallen — Mock-Entwurf von ${gen.actor} braucht besondere Prüfung`,
          patientId: gen.patientId,
          patientName: null,
          refId: id,
          actor: gen.actor,
          assignee: null,
          createdAt: fallback.createdAt,
          dueAt: null,
          stage: 3,
          overdue: false,
          priority: 'medium',
          actionTo: `/patients/${gen.patientId}`,
          actionLabel: 'Entwurf verifizieren',
        })
      }
    }
  }
  return tasks
}

/** Approved documents and sent communications → completed items. */
export function completedFromAudit(events: AuditEntry[]): CompletedItem[] {
  const out: CompletedItem[] = []
  for (const e of events) {
    if (e.action === 'DOCUMENT_APPROVED' && e.entityId != null) {
      out.push({
        id: `done-doc-${e.entityId}-${e.createdAt}`,
        title: `Dokumentation #${e.entityId} freigegeben`,
        detail: `Prüfer ${e.actor}${e.model ? ` · ${e.model}` : ''}`,
        at: e.createdAt,
        actor: e.actor,
        patientRef: e.patientId != null ? `Patient #${e.patientId}` : null,
      })
    }
    if (e.action === 'COMMUNICATION_SENT' && e.entityId != null) {
      out.push({
        id: `done-comm-${e.entityId}-${e.createdAt}`,
        title: `Patienteninformation #${e.entityId} versendet`,
        detail: `Versendet von ${e.actor}`,
        at: e.createdAt,
        actor: e.actor,
        patientRef: e.patientId != null ? `Patient #${e.patientId}` : null,
      })
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at))
}

/** Personal activity feed → completed items (therapist view, no admin rights needed). */
export function completedFromActivity(entries: TherapistAuditEntry[]): CompletedItem[] {
  return entries.map((e, i) => ({
    id: `done-act-${i}-${e.createdAt}`,
    title: e.detail,
    detail: e.action,
    at: e.createdAt,
    actor: null,
    patientRef: e.patientRef,
  }))
}

/** Direct communications list (patient-scoped fetch) → review/send tasks. */
export function tasksFromCommunications(
  comms: (Pick<Communication, 'id' | 'status' | 'subject' | 'createdBy' | 'createdAt'> & {
    patientId: number
    patientName: string | null
  })[],
  now: string,
): WorkTask[] {
  return comms
    .filter((c) => c.status === 'DRAFT' || c.status === 'APPROVED')
    .map((c) => {
      const dueAt = c.status === 'DRAFT' ? isoPlusHours(c.createdAt, REVIEW_SLA_HOURS) : null
      const overdue = dueAt != null && new Date(now).getTime() > new Date(dueAt).getTime()
      const isSend = c.status === 'APPROVED'
      return {
        id: `comm-direct-${c.id}`,
        kind: (isSend ? 'send-comm' : 'review-comm') as TaskKind,
        title: `${isSend ? 'Versenden' : 'Prüfen'}: “${c.subject}” (${c.patientName ?? `Patient #${c.patientId}`})`,
        detail: isSend ? 'Freigegeben — versandbereit' : `Entwurf von ${c.createdBy ?? '–'}`,
        patientId: c.patientId,
        patientName: c.patientName,
        refId: c.id,
        actor: c.createdBy,
        assignee: null,
        createdAt: c.createdAt,
        dueAt,
        stage: (isSend ? 4 : 3) as StageIndex,
        overdue,
        priority: priorityFor(dueAt, now, overdue),
        actionTo: `/patients/${c.patientId}`,
        actionLabel: isSend ? 'Versenden' : 'Prüfen',
      }
    })
}

/**
 * "My Work" = assigned to me, created by me, or claimable pool work I may
 * perform (review/send when I hold approval rights). Everything else is team.
 */
export function splitMine(
  tasks: WorkTask[],
  username: string,
  canDecide: boolean,
): { mine: WorkTask[]; team: WorkTask[] } {
  const mine: WorkTask[] = []
  const team: WorkTask[] = []
  for (const t of tasks) {
    if (
      t.assignee === username ||
      t.actor === username ||
      (t.assignee == null &&
        canDecide &&
        (t.kind === 'review-draft' ||
          t.kind === 'verify-draft' ||
          t.kind === 'review-comm' ||
          t.kind === 'send-comm' ||
          t.kind === 'rework-draft'))
    ) {
      mine.push(t)
    } else {
      team.push(t)
    }
  }
  return { mine, team }
}

export interface TaskFilter {
  q: string
  kinds: TaskKind[] | 'ALL'
  stages: StageIndex[] | 'ALL'
  priorities: TaskPriority[] | 'ALL'
  overdueOnly: boolean
}

export function filterTasks(tasks: WorkTask[], f: TaskFilter): WorkTask[] {
  const q = f.q.trim().toLowerCase()
  return tasks.filter((t) => {
    if (f.kinds !== 'ALL' && !f.kinds.includes(t.kind)) return false
    if (f.stages !== 'ALL' && !f.stages.includes(t.stage)) return false
    if (f.priorities !== 'ALL' && !f.priorities.includes(t.priority)) return false
    if (f.overdueOnly && !t.overdue) return false
    if (q && !`${t.title} ${t.detail} ${t.patientName ?? ''}`.toLowerCase().includes(q)) return false
    return true
  })
}

const PRIORITY_RANK: Record<TaskPriority, number> = { high: 0, medium: 1, normal: 2 }

/** Overdue first, then priority, then earliest due date. */
export function sortTasks(tasks: WorkTask[]): WorkTask[] {
  return [...tasks].sort((a, b) => {
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1
    if (PRIORITY_RANK[a.priority] !== PRIORITY_RANK[b.priority])
      return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
    return (a.dueAt ?? a.createdAt).localeCompare(b.dueAt ?? b.createdAt)
  })
}
