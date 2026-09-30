import { afterEach, expect, it, vi } from 'vitest'
import { api } from './api'
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})
it('bricht hängende Anfragen ab und meldet unklaren Speicherstatus', async () => {
  vi.useFakeTimers()
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
        }),
    ),
  )
  const result = expect(api.addNote(1, 'Notiz', 'retry-key')).rejects.toThrow('Speicherstatus')
  await vi.advanceTimersByTimeAsync(20000)
  await result
})
it('wiederholt eine unsichere Schreiboperation nicht automatisch', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response('{}', { status: 503 }))
  vi.stubGlobal('fetch', fetcher)
  await expect(api.createPatient('Vorname', 'Nachname')).rejects.toThrow()
  expect(fetcher).toHaveBeenCalledOnce()
})
it('behält bei Notiz-Retries dieselbe Speicher-ID bei', async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(new Response('{}', { status: 503, headers: { 'Retry-After': '0' } }))
    .mockResolvedValueOnce(new Response('{}'))
  vi.stubGlobal('fetch', fetcher)
  await api.addNote(1, 'Notiz', 'stable-id')
  expect(fetcher).toHaveBeenCalledTimes(2)
  expect(fetcher.mock.calls.map((call) => call[1].headers['Idempotency-Key'])).toEqual([
    'stable-id',
    'stable-id',
  ])
})
