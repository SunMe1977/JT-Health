import { afterEach, describe, expect, it, vi } from 'vitest'
import { integrationApi, portalRequest, sandboxData } from './integrationApi'

afterEach(() => vi.unstubAllGlobals())
describe('isolated portal transport', () => {
  it('sends the dedicated bearer without staff cookies and never refreshes a staff session on 401', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ message: 'Patientenzugang abgelaufen' }), { status: 401 }),
      )
    vi.stubGlobal('fetch', fetchMock)
    await expect(portalRequest('', 'synthetic-portal-token')).rejects.toThrow('Patientenzugang abgelaufen')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/v1/patient-portal',
      expect.objectContaining({
        credentials: 'omit',
        cache: 'no-store',
        headers: expect.objectContaining({ Authorization: 'Bearer synthetic-portal-token' }),
      }),
    )
  })
  it('handles an empty successful logout response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })))
    await expect(portalRequest('/logout', 'synthetic', 'POST')).resolves.toBeUndefined()
  })
})
describe('sandbox safety defaults', () => {
  it('does not imply telephone or transport consent', () => {
    expect(sandboxData('voice').consent).toBe(false)
    expect(sandboxData('transport').consent).toBe(false)
  })
  it('submits a version and an idempotency key when changing an existing operation', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)
    await integrationApi.command(
      'payment',
      'capture',
      {},
      { id: 'synthetic-id', kind: 'payment', state: 'AUTHORIZED', data: {}, revision: 7, mode: 'SANDBOX' },
    )
    const options = fetchMock.mock.calls[0][1] as RequestInit
    expect((options.headers as Record<string, string>)['Idempotency-Key']).toMatch(/^[0-9a-f-]{36}$/)
    expect(JSON.parse(String(options.body))).toMatchObject({
      operationId: 'synthetic-id',
      expectedRevision: 7,
      action: 'capture',
    })
  })
})
