import type {
  AdminUser,
  AiConsent,
  AiModels,
  AuditEntry,
  AuditPage,
  Communication,
  DashboardAppointment,
  DashboardSummary,
  Document,
  EvaluationTestCase,
  EvalRunStatus,
  EvalRunTicket,
  LoginResponse,
  OpenDocument,
  PageResponse,
  PatientDetail,
  PatientSummary,
  PatientContact,
  PermissionCatalogEntry,
  PermissionsOverview,
  PromptEntry,
  PromptDetail,
  PromptOption,
  OptimizeSuggestion,
  Role,
  RoleEntry,
  TherapistAuditEntry,
  PromptEvaluation,
  ProviderEntry,
  UserContact,
  UserPermissionsDetail,
} from './types'
import { t } from './i18n'
import { newIdempotencyKey } from './idempotency'

// Versionierte API-Basis (stabile v1): Der Backend-Filter leitet /api/v1/*
// transparent auf die kanonischen Handler weiter; Antworten tragen
// X-API-Version. Basis hier zentral, damit Clients früh umstellen.
const API_BASE = '/api/v1'

const API_CREDENTIALS: RequestCredentials = 'same-origin'

type UnauthenticatedListener = () => void
const unauthenticatedListeners = new Set<UnauthenticatedListener>()

export function onUnauthenticated(listener: UnauthenticatedListener): () => void {
  unauthenticatedListeners.add(listener)
  return () => {
    unauthenticatedListeners.delete(listener)
  }
}

function notifyUnauthenticated() {
  unauthenticatedListeners.forEach((listener) => listener())
}

let refreshInFlight: Promise<boolean> | null = null
function refreshSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = timedRequest(
      (signal) => fetch(`${API_BASE}/auth/refresh`, { method: 'POST', credentials: API_CREDENTIALS, signal }),
      undefined,
      10000,
    )
      .then((response) => response.ok)
      .catch(() => false)
      .finally(() => {
        refreshInFlight = null
      })
  }
  return refreshInFlight
}

interface RequestOptions {
  retryOnUnauthorized?: boolean
}

export class ApiError extends Error {
  readonly status: number
  /** Geparster Antwort-Body (falls vorhanden) — für strukturiertes Fehler-Handling. */
  readonly body: Record<string, unknown> | null

  constructor(status: number, message: string, body: Record<string, unknown> | null = null) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.body = body
  }
}

/** Serverstand, den der Backend bei einem Versionskonflikt (409) mitschickt. */
export interface DraftConflictBody {
  serverContent?: string | null
  serverVersion?: number
  serverUpdatedBy?: string | null
  serverUpdatedAt?: string | null
  documentStatus?: string
}

/**
 * 409 beim Speichern eines Entwurfs: Jemand anderes hat zwischenzeitlich
 * gespeichert. Trägt den aktuellen Serverstand, damit die UI auflösen kann,
 * welche Fassung gewinnt — statt still zu überschreiben.
 */
export class DraftConflictError extends Error {
  readonly status = 409
  readonly conflict: DraftConflictBody

  constructor(message: string, conflict: DraftConflictBody) {
    super(message)
    this.name = 'DraftConflictError'
    this.conflict = conflict
  }
}

function friendlyHttpMessage(status: number): string {
  switch (status) {
    case 400:
      return t('api.err.400')
    case 401:
      return t('api.err.401')
    case 403:
      return t('api.err.403')
    case 404:
      return t('api.err.404')
    case 409:
      return t('api.err.409')
    case 413:
      return t('api.err.413')
    case 415:
      return t('api.err.415')
    case 429:
      return t('api.err.429')
    case 502:
      return t('api.err.502')
    case 504:
      return t('api.err.504')
    default:
      return status >= 500 ? t('api.err.500') : t('api.err.other', { status })
  }
}

export async function request<T>(
  path: string,
  options: RequestInit = {},
  opts: RequestOptions = {},
): Promise<T> {
  return timedRequest(
    (signal) => requestInner<T>(path, { ...options, signal }, opts),
    options.signal,
    path.includes('/generate') || path.endsWith('/transcribe') ? 120000 : 20000,
  )
}

async function timedRequest<T>(
  run: (signal: AbortSignal) => Promise<T>,
  parent?: AbortSignal | null,
  milliseconds = 20000,
): Promise<T> {
  const controller = new AbortController()
  const cancel = () => controller.abort(parent?.reason)
  if (parent?.aborted) cancel()
  parent?.addEventListener('abort', cancel, { once: true })
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, milliseconds)
  try {
    return await run(controller.signal)
  } catch (error) {
    if (timedOut) throw new Error(t('workflow.requestTimeout'))
    throw error
  } finally {
    clearTimeout(timer)
    parent?.removeEventListener('abort', cancel)
  }
}

async function requestInner<T>(path: string, options: RequestInit, opts: RequestOptions): Promise<T> {
  const { retryOnUnauthorized = true } = opts
  const headers: Record<string, string> = { ...(options.headers as Record<string, string> | undefined) }
  if (options.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json'

  let response = await fetch(`${API_BASE}${path}`, { ...options, headers, credentials: API_CREDENTIALS })

  if (response.status === 401 && retryOnUnauthorized) {
    if (await refreshSession()) {
      return request<T>(path, options, { retryOnUnauthorized: false })
    }
    notifyUnauthenticated()
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    if (response.ok) break
    const safeToRetry =
      ['GET', 'HEAD'].includes(options.method ?? 'GET') || Boolean(headers['Idempotency-Key'])
    const shouldRetry = safeToRetry && (response.status === 429 || response.status >= 500)
    if (!shouldRetry) break
    const retryAfter = response.headers.get('Retry-After')
    const parsed = retryAfter ? Number(retryAfter) : NaN
    const delayMs =
      retryAfter && Number.isFinite(parsed) && parsed >= 0
        ? Math.min(parsed * 1000, 10_000)
        : Math.min(500 * Math.pow(2, attempt) + Math.random() * 200, 10_000)
    await new Promise<void>((resolve, reject) => {
      const abort = () => {
        clearTimeout(timer)
        reject(new DOMException('Aborted', 'AbortError'))
      }
      const timer = setTimeout(() => {
        options.signal?.removeEventListener('abort', abort)
        resolve()
      }, delayMs)
      if (options.signal?.aborted) abort()
      else options.signal?.addEventListener('abort', abort, { once: true })
    })
    response = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
      credentials: API_CREDENTIALS,
      signal: options.signal,
    })
  }
  if (!response.ok) {
    let message = friendlyHttpMessage(response.status)
    let parsed: Record<string, unknown> | null = null
    try {
      parsed = (await response.json()) as Record<string, unknown>
      if (typeof parsed.message === 'string' && parsed.message) message = parsed.message
    } catch {
      /* ignore */
    }
    throw new ApiError(response.status, message, parsed)
  }
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

export const api = {
  exportPatient: (id: number) => request<Record<string, unknown>>(`/patients/${id}/export`),
  workspaceDrafts: () =>
    request<{ key: string; content: string | null; revision: string | null }[]>('/workspace-drafts'),
  saveWorkspaceDraft: (key: string, content: string | null, expectedRevision: string | null) =>
    request<{ key: string; content: string | null; revision: string | null }>('/workspace-drafts', {
      method: 'PUT',
      body: JSON.stringify({ key, content, expectedRevision }),
    }),
  login: (username: string, password: string, otp?: string) =>
    request<LoginResponse>(
      '/auth/login',
      { method: 'POST', body: JSON.stringify({ username, password, otp }) },
      { retryOnUnauthorized: false },
    ),

  logout: () => request<void>('/auth/logout', { method: 'POST' }, { retryOnUnauthorized: false }),
  me: () => request<LoginResponse>('/auth/me'),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<void>(
      '/auth/password',
      { method: 'POST', body: JSON.stringify({ currentPassword, newPassword }) },
      { retryOnUnauthorized: false },
    ),

  patientsPage: (page: number, size: number, q?: string) => {
    const params = new URLSearchParams({ page: String(page), size: String(size) })
    if (q != null && q.trim() !== '') params.set('q', q.trim())
    return request<PageResponse<PatientSummary>>(`/patients?${params.toString()}`)
  },
  patient: (id: number, signal?: AbortSignal) => request<PatientDetail>(`/patients/${id}`, { signal }),
  createPatient: (firstName: string, lastName: string, contact?: PatientContact) =>
    request<PatientSummary>('/patients', {
      method: 'POST',
      body: JSON.stringify({ firstName, lastName, contact: contact ?? null }),
    }),
  updatePatient: (id: number, contact: PatientContact, expectedVersion: number) =>
    request<PatientSummary>(`/patients/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ contact, expectedVersion }),
    }),

  addAppointment: (patientId: number, occursAt: string, reason: string) =>
    request(`/patients/${patientId}/appointments`, {
      method: 'POST',
      body: JSON.stringify({ occursAt, reason }),
    }),
  addNote: (patientId: number, body: string, key = newIdempotencyKey()) =>
    request(`/patients/${patientId}/notes`, {
      method: 'POST',
      headers: { 'Idempotency-Key': key },
      body: JSON.stringify({ body }),
    }),

  generationStatus: (patientId: number, key: string) =>
    request<{ status: string; documentId: number | null }>(
      `/patients/${patientId}/documents/generation/${encodeURIComponent(key)}`,
    ),
  transcribe: (patientId: number, audio: Blob, signal?: AbortSignal) =>
    request<{ text: string }>(`/patients/${patientId}/transcribe`, {
      method: 'POST',
      body: audio,
      headers: { 'Content-Type': audio.type || 'audio/webm' },
      signal,
    }),
  generateDocument: (
    patientId: number,
    sourceNotes: string,
    model?: string,
    promptVersionId?: number,
    idempotencyKey?: string,
  ) =>
    request<Document>(`/patients/${patientId}/documents/generate`, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey ?? newIdempotencyKey() },
      body: JSON.stringify({
        sourceNotes,
        ...(model != null ? { model } : {}),
        ...(promptVersionId != null ? { promptVersionId } : {}),
      }),
    }),
  approveDocument: (patientId: number, documentId: number, content: string) =>
    request<Document>(`/patients/${patientId}/documents/${documentId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    }),

  /**
   * Speichert den Bearbeitungsstand eines Entwurfs serverseitig, ohne Freigabe.
   *
   * `expectedVersion` ist die zuletzt gesehene `draftVersion`. Weicht der Serverstand
   * ab (parallele Bearbeitung), antwortet der Server 409 mit dem aktuellen Stand —
   * es wird NIE überschrieben. `DraftConflictError` trägt diesen Stand, damit die UI
   * eine verständliche Entscheidung anbieten kann.
   */
  saveDocumentDraft: (patientId: number, documentId: number, content: string, expectedVersion: number) =>
    request<Document>(`/patients/${patientId}/documents/${documentId}/draft`, {
      method: 'PUT',
      body: JSON.stringify({ content, expectedVersion }),
    }).catch((e: unknown) => {
      if (e instanceof ApiError && e.status === 409 && e.body) {
        throw new DraftConflictError(e.message, e.body as DraftConflictBody)
      }
      throw e
    }),
  rejectDocument: (patientId: number, documentId: number) =>
    request<Document>(`/patients/${patientId}/documents/${documentId}/reject`, { method: 'POST' }),

  dashboard: () => request<DashboardSummary>('/dashboard/summary'),
  version: () => request<{ version: string; status: string }>('/version'),
  dashboardAppointments: (days = 30) =>
    request<DashboardAppointment[]>(`/dashboard/appointments?days=${days}`),
  dashboardOpenDocuments: () => request<OpenDocument[]>('/dashboard/open-documents'),
  audit: (limit?: number) => request<AuditEntry[]>(`/audit${limit != null ? `?limit=${limit}` : ''}`),
  auditPage: (page: number, size: number, q?: string, action?: string) => {
    const params = new URLSearchParams({ page: String(page), size: String(size) })
    if (q != null && q.trim() !== '') params.set('q', q.trim())
    if (action != null && action !== '' && action !== 'ALL') params.set('action', action)
    return request<AuditPage>(`/audit?${params.toString()}`)
  },
  myActivity: (limit?: number) =>
    request<TherapistAuditEntry[]>(`/audit/my-activity${limit != null ? `?limit=${limit}` : ''}`),

  adminUsers: () => request<AdminUser[]>('/admin/users'),
  adminCreateUser: (
    username: string,
    displayName: string,
    role: string,
    password: string,
    contact?: UserContact,
  ) =>
    request<AdminUser>('/admin/users', {
      method: 'POST',
      body: JSON.stringify({ username, displayName, role, password, contact: contact ?? null }),
    }),
  adminUpdateUser: (
    id: number,
    update: { displayName?: string; role?: string; enabled?: boolean; contact?: UserContact },
  ) => request<AdminUser>(`/admin/users/${id}`, { method: 'PATCH', body: JSON.stringify(update) }),
  adminResetUserPassword: (id: number, password: string) =>
    request<void>(`/admin/users/${id}/password`, { method: 'POST', body: JSON.stringify({ password }) }),
  adminUserPermissions: (id: number) => request<UserPermissionsDetail>(`/admin/users/${id}/permissions`),
  adminSaveUserPermissions: (id: number, overrides: Record<string, boolean>) =>
    request<UserPermissionsDetail>(`/admin/users/${id}/permissions`, {
      method: 'PUT',
      body: JSON.stringify({ overrides }),
    }),
  permissionCatalog: () => request<PermissionCatalogEntry[]>('/admin/permissions/catalog'),
  permissionRoles: () => request<RoleEntry[]>('/admin/permissions/roles'),
  permissionsOverview: () => request<PermissionsOverview>('/admin/permissions/overview'),
  adminPrompts: () => request<PromptEntry[]>('/admin/prompts'),
  adminPrompt: (id: number) => request<PromptDetail>(`/admin/prompts/${id}`),
  adminCreatePrompt: (name: string, content: string) =>
    request<PromptDetail>('/admin/prompts', {
      method: 'POST',
      body: JSON.stringify({ name, content }),
    }),
  aiPromptOptions: (signal?: AbortSignal) => request<PromptOption[]>('/admin/prompts/options', { signal }),
  adminUpdatePrompt: (id: number, update: { name: string; content: string; active: boolean }) =>
    request<PromptDetail>(`/admin/prompts/${id}`, { method: 'PUT', body: JSON.stringify(update) }),
  optimizePrompt: (id: number, model?: string) =>
    request<OptimizeSuggestion>(`/admin/prompts/${id}/optimize`, {
      method: 'POST',
      body: JSON.stringify({ model: model ?? null }),
    }),
  adminProviders: () => request<ProviderEntry[]>('/admin/providers'),

  aiModels: (signal?: AbortSignal) => request<AiModels>('/ai/models', { signal }),
  saveKiloModel: (model: string) =>
    request<AiModels>('/ai/models', {
      method: 'PUT',
      body: JSON.stringify({ model }),
    }),

  aiConsent: () => request<AiConsent>('/admin/organisation/ai-consent'),
  updateAiConsent: (externalAiConsent: boolean) =>
    request<AiConsent>('/admin/organisation/ai-consent', {
      method: 'PUT',
      body: JSON.stringify({ externalAiConsent }),
    }),
  evalTestCases: () => request<EvaluationTestCase[]>('/admin/evaluations/test-cases'),
  evalUpdateTestCase: (testCaseId: number, expectedOutput: string) =>
    request<EvaluationTestCase>(`/admin/evaluations/test-cases/${testCaseId}`, {
      method: 'PUT',
      body: JSON.stringify({ expectedOutput }),
    }),
  evalRun: (promptVersionId: number, model?: string) =>
    request<PromptEvaluation[]>('/admin/evaluations/run', {
      method: 'POST',
      body: JSON.stringify(model ? { promptVersionId, model } : { promptVersionId }),
    }),
  // Asynchroner Lauf (202 + Ticket): KI-Aufrufe dauern laenger als Proxys
  // Anfragen offen halten — statt 502 kommt der Status per Polling.
  evalRunAsync: (promptVersionId: number, model?: string) =>
    request<EvalRunTicket>('/admin/evaluations/run-async', {
      method: 'POST',
      body: JSON.stringify(model ? { promptVersionId, model } : { promptVersionId }),
    }),
  evalRunStatus: (runId: string) => request<EvalRunStatus>(`/admin/evaluations/runs/${runId}`),
  evalList: () => request<PromptEvaluation[]>('/admin/evaluations'),
  evalClearHistory: () => request<{ deleted: number }>('/admin/evaluations/history', { method: 'DELETE' }),
  evalScore: (evaluationId: number, manualScore: number, note: string) =>
    request<PromptEvaluation>(`/admin/evaluations/${evaluationId}/score`, {
      method: 'PUT',
      body: JSON.stringify({ manualScore, note }),
    }),
  evalAccept: (evaluationId: number, note: string) =>
    request<PromptEvaluation>(`/admin/evaluations/${evaluationId}/accept`, {
      method: 'PUT',
      body: JSON.stringify({ note }),
    }),

  communications: (patientId: number, signal?: AbortSignal) =>
    request<Communication[]>(`/patients/${patientId}/communications`, { signal }),
  generateCommunication: (patientId: number, documentationId: number) =>
    request<Communication>(`/patients/${patientId}/communications/generate`, {
      method: 'POST',
      body: JSON.stringify({ documentationId }),
    }),
  approveCommunication: (patientId: number, communicationId: number, subject: string, body: string) =>
    request<Communication>(`/patients/${patientId}/communications/${communicationId}/approve`, {
      method: 'POST',
      body: JSON.stringify({ subject, body }),
    }),
  sendCommunication: (patientId: number, communicationId: number) =>
    request<Communication>(`/patients/${patientId}/communications/${communicationId}/send`, {
      method: 'POST',
    }),
}

export const roleLabel = (role: Role) =>
  role === 'ADMIN' ? 'Admin' : role === 'THERAPIST' ? 'Therapeut' : 'Mitarbeiter'

/**
 * Wartet auf Abschluss eines asynchronen Regressionslaufs (Polling alle
 * 3 s, max. 10 Min). Wirft bei FAILED oder Timeout einen Fehler.
 */
export async function waitForEvalRun(runId: string, timeoutMs = 600_000): Promise<EvalRunStatus> {
  const deadline = Date.now() + timeoutMs
  for (;;) {
    const state = await api.evalRunStatus(runId)
    if (state.status !== 'RUNNING') return state
    if (Date.now() > deadline) {
      throw new Error('Evaluierung dauert zu lange — bitte später in der Liste prüfen')
    }
    await new Promise((resolve) => setTimeout(resolve, 3000))
  }
}
