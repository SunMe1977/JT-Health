import { LOCALES, getLang, t } from './i18n'

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '–'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString(LOCALES[getLang()], {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '–'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString(LOCALES[getLang()])
}

export function todayLocal(): string {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  LOGIN: 'audit.LOGIN',
  LOGIN_FAILED: 'audit.LOGIN_FAILED',
  ACCESS_DENIED: 'audit.ACCESS_DENIED',
  PATIENT_CREATED: 'audit.PATIENT_CREATED',
  PATIENT_PURGED: 'audit.PATIENT_PURGED',
  AI_DOCUMENT_GENERATED: 'audit.AI_DOCUMENT_GENERATED',
  AI_FALLBACK_USED: 'audit.AI_FALLBACK_USED',
  AI_INJECTION_SUSPECTED: 'audit.AI_INJECTION_SUSPECTED',
  DOCUMENT_APPROVED: 'audit.DOCUMENT_APPROVED',
  DOCUMENT_REJECTED: 'audit.DOCUMENT_REJECTED',
  DOCUMENT_DRAFT_SAVED: 'audit.DOCUMENT_DRAFT_SAVED',
  COMMUNICATION_GENERATED: 'audit.COMMUNICATION_GENERATED',
  COMMUNICATION_SENT: 'audit.COMMUNICATION_SENT',
}

const AUDIT_ACTION_CLASS: Record<string, string> = {
  LOGIN: 'action',
  LOGIN_FAILED: 'rejected',
  ACCESS_DENIED: 'rejected',
  PATIENT_CREATED: 'action',
  PATIENT_PURGED: 'rejected',
  AI_DOCUMENT_GENERATED: 'action',
  AI_FALLBACK_USED: 'rejected',
  AI_INJECTION_SUSPECTED: 'rejected',
  DOCUMENT_APPROVED: 'approved',
  DOCUMENT_REJECTED: 'rejected',
  DOCUMENT_DRAFT_SAVED: 'pending',
  COMMUNICATION_GENERATED: 'action',
  COMMUNICATION_SENT: 'approved',
}

export function auditActionLabel(action: string): string {
  if (!action) return 'Aktivität'
  const normalized = action
    .replace(/^GENERATE$/, 'AI_DOCUMENT_GENERATED')
    .replace(/^APPROVE$/, 'DOCUMENT_APPROVED')
  if (AUDIT_ACTION_LABELS[normalized]) return t(AUDIT_ACTION_LABELS[normalized])
  return normalized
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase())
}

export function auditActionClass(action: string): string {
  return AUDIT_ACTION_CLASS[action] ?? 'action'
}

export interface AuditSentenceInput {
  actor: string
  action: string
  entityType?: string | null
  entityId?: number | null
  patientId?: number | null
}

/**
 * Concise human-readable sentence for an audit event (WHO did WHAT to WHICH
 * entity). Display-only; the verbatim technical detail stays available as
 * secondary information. Unknown actions fall back to the generic label.
 */
export function auditSentence(e: AuditSentenceInput): string {
  const id = e.entityId ?? e.patientId ?? '–'
  const patient = e.patientId != null ? t('audit.patientRef', { id: e.patientId }) : ''
  const vars = { actor: e.actor, id, patient }
  switch (e.action) {
    case 'LOGIN':
    case 'LOGIN_FAILED':
    case 'ACCESS_DENIED':
    case 'PATIENT_CREATED':
    case 'PATIENT_UPDATED':
    case 'PATIENT_PURGED':
    case 'PATIENT_PURGE':
    case 'AI_DOCUMENT_GENERATED':
    case 'AI_FALLBACK_USED':
    case 'AI_INJECTION_SUSPECTED':
    case 'DOCUMENT_APPROVED':
    case 'DOCUMENT_REJECTED':
    case 'COMMUNICATION_GENERATED':
    case 'COMMUNICATION_SENT':
    case 'USER_CREATED':
    case 'USER_ROLE_CHANGED':
    case 'CONSENT_UPDATED':
    case 'AI_MODEL_CHANGED':
      return t(`audit.s.${e.action === 'PATIENT_PURGE' ? 'PATIENT_PURGED' : e.action}`, vars)
    case 'USER_ENABLED':
    case 'USER_DISABLED':
    case 'USER_PASSWORD_CHANGED':
    case 'USER_PASSWORD_RESET':
      return t('audit.s.USER_STATUS', vars)
    case 'USER_UPDATED':
    case 'USER_PERMISSION_GRANTED':
    case 'USER_PERMISSION_REVOKED':
      return t('audit.s.USER_PERMISSION', vars)
    default:
      return `${e.actor}: ${auditActionLabel(e.action)}`
  }
}

const DOCUMENT_STATUS_LABELS: Record<string, string> = {
  DRAFT: 'docstatus.DRAFT',
  APPROVED: 'docstatus.APPROVED',
  REJECTED: 'docstatus.REJECTED',
}

export function documentStatusLabel(status: string): string {
  return DOCUMENT_STATUS_LABELS[status] ? t(DOCUMENT_STATUS_LABELS[status]) : status
}

export function documentStatusHint(status: string): string {
  if (status === 'DRAFT') return t('docstatus.hint')
  return documentStatusLabel(status)
}

/**
 * Wandelt maskierte Zeilenumbrüche (Backslash + n, wie sie z. B. aus
 * SQL-Seeds in Backend-Texten landen können) in echte Umbrüche um.
 * Texte ohne solche Sequenzen bleiben unverändert.
 */
export function normalizeLineBreaks(value: string | null | undefined): string {
  if (value == null) return ''
  return value.replace(/\\n/g, '\n')
}
