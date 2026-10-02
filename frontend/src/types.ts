export type Role = 'ADMIN' | 'THERAPIST' | 'MITARBEITER'

export interface LoginResponse {
  username: string
  displayName: string
  role: Role
  organisation: string
  /** Granulare Backend-Permissions (kann bei alten Sessions fehlen → Rolle als Fallback). */
  permissions?: string[]
}

export interface UserContact {
  firstName: string | null
  lastName: string | null
  email: string | null
  phone: string | null
  street: string | null
  zipCode: string | null
  city: string | null
  country: string | null
}

export interface PatientContact {
  street: string | null
  zipCode: string | null
  city: string | null
  country: string | null
  phone: string | null
  email: string | null
  birthDate: string | null
  emergencyContactName: string | null
  emergencyContactPhone: string | null
}

export interface PatientSummary {
  id: number
  firstName: string
  lastName: string
  organisation: string
  city: string | null
  phone: string | null
}

export interface PageResponse<T> {
  content: T[]
  page: number
  size: number
  totalElements: number
  totalPages: number
}

export interface Appointment {
  id: number
  patientId: number
  occursAt: string
  reason: string | null
  createdBy: string | null
  createdAt: string
}

export interface Note {
  id: number
  patientId: number
  body: string
  author: string | null
  createdAt: string
}

/**
 * Dokumentansicht.
 *
 * Drei bewusst getrennte Texte: `aiDraft` ist das unveränderliche KI-Original,
 * `content` der freigegebene Endbestand, `draftContent` der bearbeitbare
 * Arbeitsstand des Menschen (serverseitig gespeichert, ohne Freigabe).
 * `draftVersion` ist der Optimistic-Locking-Zähler gegen paralleles Überschreiben.
 */
export interface Document {
  id: number
  patientId: number
  patientName: string | null
  sourceNotes: string
  aiDraft: string
  content: string | null
  status: 'DRAFT' | 'APPROVED' | 'REJECTED'
  aiProvider: string
  aiModel: string
  promptVersion: string | null
  createdBy: string | null
  approvedBy: string | null
  createdAt: string
  updatedAt: string
  draftContent: string | null
  draftVersion: number
  draftUpdatedBy: string | null
  draftUpdatedAt: string | null
}

export interface PatientDetail {
  contactVersion?: number
  id: number
  firstName: string
  lastName: string
  organisation: string
  street: string | null
  zipCode: string | null
  city: string | null
  country: string | null
  phone: string | null
  email: string | null
  birthDate: string | null
  emergencyContactName: string | null
  emergencyContactPhone: string | null
  appointments: Appointment[]
  notes: Note[]
  documents: Document[]
}

export interface DashboardSummary {
  patients: number
  openDocuments: number
  pendingApprovals: number
  aiActivities: number
}

export interface DashboardAppointment {
  id: number
  patientId: number
  patientName: string
  occursAt: string
  reason: string | null
}

export interface OpenDocument {
  id: number
  patientId: number
  patientName: string
  aiProvider: string
  aiModel: string
  status: string
  createdAt: string
}

export interface AuditEntry {
  id: number
  actorUserId: number | null
  actor: string
  action: string
  entityType: string | null
  entityId: number | null
  patientId: number | null
  model: string | null
  promptVersion: string | null
  detail: string
  createdAt: string
}

export interface AuditPage {
  content: AuditEntry[]
  page: number
  size: number
  totalElements: number
  totalPages: number
}

export interface TherapistAuditEntry {
  action: string
  detail: string
  patientRef: string | null
  createdAt: string
}

export interface AdminUser {
  id: number
  username: string
  displayName: string
  firstName: string | null
  lastName: string | null
  email: string | null
  phone: string | null
  street: string | null
  zipCode: string | null
  city: string | null
  country: string | null
  role: Role
  organisation: string
  enabled: boolean
  /** ISO-Zeitpunkt der letzten Audit-Aktivität (null = keine). */
  lastActivityAt: string | null
  /** Anzahl effektiver Permissions (Rolle + Overrides). */
  permissionCount: number
  /** Anzahl individueller Overrides. */
  customOverrideCount: number
}

export type PermissionSource =
  'INHERITED_GRANTED' | 'INHERITED_DENIED' | 'OVERRIDE_GRANTED' | 'OVERRIDE_DENIED'

export interface PermissionDetailEntry {
  key: string
  category: string
  label: string
  description: string
  dangerous: boolean
  roleGranted: boolean
  override: boolean | null
  effective: boolean
  source: PermissionSource
}

export interface UserPermissionsDetail {
  id: number
  username: string
  displayName: string
  role: Role
  organisation: string
  enabled: boolean
  permissions: PermissionDetailEntry[]
}

export interface PermissionCatalogEntry {
  key: string
  category: string
  categoryLabel: string
  label: string
  description: string
  dangerous: boolean
}

export interface RoleEntry {
  role: Role
  permissionCount: number
  permissions: string[]
}

export interface PermissionsOverview {
  users: number
  roles: number
  customOverrides: number
  admins: number
  usersWithCustomPermissions: number
}

export interface PromptEntry {
  id: number
  name: string
  version: number
  active: boolean
  /** True, sobald Dokumente auf diese Version verweisen — Inhalt ist dann unveränderbar. */
  immutable: boolean
}

/** Master-Prompt-Auswahl fuer die Generierung: Metadaten only, nie Inhalte. */
export interface PromptOption {
  id: number
  name: string
  version: number
  active: boolean
  label: string
}

export interface PromptDetail {
  id: number
  name: string
  version: number
  active: boolean
  /** True, sobald Dokumente auf diese Version verweisen — Inhalt ist dann unveränderbar. */
  immutable: boolean
  content: string
  createdAt: string
}

export interface OptimizeSuggestion {
  suggestion: string
  model: string | null
  failuresConsidered: number
}

export interface EvalRunTicket {
  runId: string
  status: string
}

export interface EvalRunStatus {
  runId: string
  status: 'RUNNING' | 'DONE' | 'FAILED'
  total: number
  done: number
  failed: number
  error: string | null
}

export interface ProviderEntry {
  id: number
  name: string
  model: string | null
  baseUrl: string | null
  active: boolean
  current: boolean
  warning: string | null
}

export interface Communication {
  id: number
  patientId: number
  documentationId: number | null
  subject: string
  body: string
  status: 'DRAFT' | 'APPROVED' | 'SENT'
  deliveryMethod: string
  createdBy: string | null
  sentBy: string | null
  sentAt: string | null
  createdAt: string
  updatedAt: string
}

export interface EvaluationTestCase {
  id: number
  testKey: string
  title: string
  inputNotes: string | null
  expectedOutput: string | null
}

export interface PromptEvaluation {
  id: number
  promptVersionId: number
  testCaseId: number
  testKey: string | null
  title: string | null
  inputNotes: string | null
  model: string | null
  generatedOutput: string | null
  expectedOutput: string | null
  regressionStatus: string | null
  missingMarkers: string[] | null
  manualScore: number | null
  reviewer: string | null
  note: string | null
  createdAt: string
}

export interface AiConsent {
  externalAiConsent: boolean
  pseudonymizationMode: string
  dataResidencyNote: string
}

export interface AiModels {
  activeProvider: string
  defaultModel: string
  models: string[]
}
