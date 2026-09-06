export type Role = 'ADMIN' | 'THERAPIST' | 'MITARBEITER'

export interface LoginResponse {
  token: string
  username: string
  displayName: string
  role: Role
  organisation: string
}

export interface PatientSummary {
  id: number
  firstName: string
  lastName: string
  organisation: string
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
}

export interface PatientDetail {
  id: number
  firstName: string
  lastName: string
  organisation: string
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

export interface AuditEntry {
  id: number
  actorUserId: number | null
  actor: string
  action: string
  entityType: string | null
  entityId: number | null
  patientName: string | null
  model: string | null
  promptVersion: string | null
  detail: string
  createdAt: string
}

export interface AdminUser {
  id: number
  username: string
  displayName: string
  role: string
  organisation: string
}

export interface PromptEntry {
  id: number
  name: string
  version: number
  active: boolean
}

export interface ProviderEntry {
  id: number
  name: string
  model: string | null
  baseUrl: string | null
  active: boolean
}
