import type {
  AdminUser,
  AuditEntry,
  DashboardSummary,
  Document,
  LoginResponse,
  PatientDetail,
  PatientSummary,
  PromptEntry,
  ProviderEntry,
  Role,
} from './types'

const TOKEN_KEY = 'jthealth.token'
const USER_KEY = 'jthealth.user'

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function getUser(): LoginResponse | null {
  const raw = localStorage.getItem(USER_KEY)
  return raw ? (JSON.parse(raw) as LoginResponse) : null
}

export function setSession(login: LoginResponse) {
  localStorage.setItem(TOKEN_KEY, login.token)
  localStorage.setItem(USER_KEY, JSON.stringify(login))
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USER_KEY)
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { ...(options.headers as Record<string, string> | undefined) }
  const token = getToken()
  if (token) headers['Authorization'] = `Bearer ${token}`
  if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json'

  const response = await fetch(`/api${path}`, { ...options, headers })
  if (response.status === 401) {
    clearSession()
    window.location.href = '/login'
    throw new Error('Nicht angemeldet')
  }
  if (!response.ok) {
    let message = `Fehler ${response.status}`
    try {
      const body = await response.json()
      if (body.message) message = body.message
    } catch {
      /* ignore */
    }
    throw new Error(message)
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

export const api = {
  login: (username: string, password: string) =>
    request<LoginResponse>('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) }),

  patients: () => request<PatientSummary[]>('/patients'),
  patient: (id: number) => request<PatientDetail>(`/patients/${id}`),

  addAppointment: (patientId: number, occursAt: string, reason: string) =>
    request(`/patients/${patientId}/appointments`, { method: 'POST', body: JSON.stringify({ occursAt, reason }) }),
  addNote: (patientId: number, body: string) =>
    request(`/patients/${patientId}/notes`, { method: 'POST', body: JSON.stringify({ body }) }),

  generateDocument: (patientId: number, sourceNotes: string) =>
    request<Document>(`/patients/${patientId}/documents/generate`, {
      method: 'POST',
      body: JSON.stringify({ sourceNotes }),
    }),
  approveDocument: (patientId: number, documentId: number, content: string) =>
    request<Document>(`/patients/${patientId}/documents/${documentId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    }),
  rejectDocument: (patientId: number, documentId: number) =>
    request<Document>(`/patients/${patientId}/documents/${documentId}/reject`, { method: 'POST' }),

  dashboard: () => request<DashboardSummary>('/dashboard/summary'),
  audit: () => request<AuditEntry[]>('/audit'),

  adminUsers: () => request<AdminUser[]>('/admin/users'),
  adminPrompts: () => request<PromptEntry[]>('/admin/prompts'),
  adminProviders: () => request<ProviderEntry[]>('/admin/providers'),
}

export const roleLabel = (role: Role) =>
  role === 'ADMIN' ? 'Admin' : role === 'THERAPIST' ? 'Therapeut' : 'Mitarbeiter'
