import { request } from './api'

export type Operation = {
  id: string
  kind: string
  state: string
  data: Record<string, unknown>
  revision: number
  mode: string
}
export type Client = {
  id: string
  name: string
  purpose: string
  scopes: string[]
  expiresAt: string
  revoked: boolean
}
export type Adapter = { name: string; description: string; status: string; endpoint: string }
export type Webhook = { id: string; event_type: string; state: string; attempts: number }
export type Report = { id: string; title: string; content: string; source: string; createdAt: string }
export const integrationApi = {
  adapters: () => request<Adapter[]>('/integrations/adapters'),
  clients: () => request<Client[]>('/integrations/clients'),
  issue: (name: string, purpose: string, scopes: string[]) =>
    request<{ client: Client; token: string }>('/integrations/clients', {
      method: 'POST',
      body: JSON.stringify({ name, purpose, scopes }),
    }),
  revoke: (id: string) => request<void>(`/integrations/clients/${id}`, { method: 'DELETE' }),
  operations: () => request<Operation[]>('/integrations/operations'),
  reset: () => request<void>('/integrations/sandbox', { method: 'DELETE' }),
  availability: (resource: string, from: string, to: string) =>
    request<{ available: boolean; busy: unknown[] }>(
      '/integrations/calendar/availability?' + new URLSearchParams({ resource, from, to }),
    ),
  command: (kind: string, action: string, data: Record<string, unknown>, old?: Operation) =>
    request<Operation>('/integrations/commands', {
      method: 'POST',
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: JSON.stringify({ kind, action, data, operationId: old?.id, expectedRevision: old?.revision }),
    }),
  webhooks: () => request<Webhook[]>('/integrations/webhooks'),
  deliver: (id: string, failure: boolean) =>
    request(`/integrations/webhooks/${id}/test?failure=${failure}`, { method: 'POST' }),
  invite: (patient: number, identityVerified: boolean) =>
    request<{ invitation: string }>(`/integrations/patients/${patient}/invitation`, {
      method: 'POST',
      body: JSON.stringify({ identityVerified }),
    }),
  revokePortal: (patient: number) =>
    request(`/integrations/patients/${patient}/portal-access`, { method: 'DELETE' }),
  shared: (patient: number) => request<Report[]>(`/integrations/patients/${patient}/reports`),
  fhir: (patient: number) => request<Record<string, unknown>>(`/integrations/patients/${patient}/fhir`),
}

// Portal credentials never enter staff refresh logic, cookies or browser storage.
export async function portalRequest<T>(
  path: string,
  token: string,
  method = 'GET',
  body?: unknown,
): Promise<T> {
  const response = await fetch(`/api/v1/patient-portal${path}`, {
    method,
    credentials: 'omit',
    cache: 'no-store',
    signal: AbortSignal.timeout(20000),
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  const value = text ? JSON.parse(text) : undefined
  if (!response.ok) throw new Error(value?.message || `Anfrage fehlgeschlagen (${response.status})`)
  return value as T
}

export function sandboxData(kind: string): Record<string, unknown> {
  const reference = `TEST-${crypto.randomUUID().slice(0, 8)}`
  switch (kind) {
    case 'calendar': {
      const start = new Date(Date.now() + 86400000)
      return {
        resource: 'Testraum 1',
        start: start.toISOString(),
        end: new Date(start.getTime() + 1800000).toISOString(),
      }
    }
    case 'voice':
      return { reference, consent: false, callbackRequested: true }
    case 'payment':
      return { reference, amountMinor: 10000, currency: 'EUR', feeMinor: 500 }
    default:
      return {
        reference,
        pickup: 'Testadresse A',
        destination: 'Testpraxis B',
        accessible: false,
        consent: false,
      }
  }
}
export const actions: Record<string, string[]> = {
  HELD: ['confirm', 'cancel'],
  CONFIRMED: ['cancel'],
  HANDOVER_REQUIRED: ['accept'],
  ACCEPTED: ['complete'],
  AUTHORIZED: ['capture', 'cancel'],
  CAPTURED: ['reconcile', 'refund'],
  RECONCILED: ['payout', 'refund'],
  QUOTED: ['book', 'cancel'],
  BOOKED: ['change', 'cancel'],
}
export const actionLabels: Record<string, string> = {
  confirm: 'Bestätigen',
  cancel: 'Stornieren',
  accept: 'Übergabe übernehmen',
  complete: 'Erledigt',
  capture: 'Einziehen (Test)',
  reconcile: 'Abgleichen',
  refund: 'Erstatten (Test)',
  payout: 'Auszahlen (Test)',
  book: 'Buchen (Test)',
  change: 'Fahrt ändern',
}
