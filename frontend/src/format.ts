export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '–'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('de-DE', {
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
  return date.toLocaleDateString('de-DE')
}

export function todayLocal(): string {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

const AUDIT_ACTION_LABELS: Record<string, string> = {
  LOGIN: 'Login',
  LOGIN_FAILED: 'Login fehlgeschlagen',
  ACCESS_DENIED: 'Zugriff verweigert',
  PATIENT_CREATED: 'Patient angelegt',
  PATIENT_PURGED: 'Patientendaten gelöscht (Purge)',
  AI_DOCUMENT_GENERATED: 'KI-Entwurf erstellt',
  AI_FALLBACK_USED: 'KI-Fallback verwendet',
  DOCUMENT_APPROVED: 'Freigegeben',
  DOCUMENT_REJECTED: 'Abgelehnt',
  COMMUNICATION_GENERATED: 'Patienteninfo erstellt',
  COMMUNICATION_SENT: 'Patienteninfo versendet',
}

const AUDIT_ACTION_CLASS: Record<string, string> = {
  LOGIN: 'action',
  LOGIN_FAILED: 'rejected',
  ACCESS_DENIED: 'rejected',
  PATIENT_CREATED: 'action',
  PATIENT_PURGED: 'rejected',
  AI_DOCUMENT_GENERATED: 'action',
  AI_FALLBACK_USED: 'rejected',
  DOCUMENT_APPROVED: 'approved',
  DOCUMENT_REJECTED: 'rejected',
  COMMUNICATION_GENERATED: 'action',
  COMMUNICATION_SENT: 'approved',
}

export function auditActionLabel(action: string): string {
  if (!action) return 'Aktivität'
  const normalized = action
    .replace(/^GENERATE$/, 'AI_DOCUMENT_GENERATED')
    .replace(/^APPROVE$/, 'DOCUMENT_APPROVED')
  if (AUDIT_ACTION_LABELS[normalized]) return AUDIT_ACTION_LABELS[normalized]
  return normalized
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase())
}

export function auditActionClass(action: string): string {
  return AUDIT_ACTION_CLASS[action] ?? 'action'
}

const DOCUMENT_STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Entwurf',
  APPROVED: 'Freigegeben',
  REJECTED: 'Abgelehnt',
}

export function documentStatusLabel(status: string): string {
  return DOCUMENT_STATUS_LABELS[status] ?? status
}

export function documentStatusHint(status: string): string {
  if (status === 'DRAFT') return 'Entwurf – fachliche Prüfung erforderlich'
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
