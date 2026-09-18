import { afterEach, describe, expect, it, vi } from 'vitest'
import { reportError } from './observability'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

describe('reportError', () => {
  it('loggt lokal und bricht nie die App (ohne Report-URL)', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(() => reportError(new Error('boom'), { where: 'test' })).not.toThrow()
      expect(consoleSpy).toHaveBeenCalledOnce()
      expect(consoleSpy.mock.calls[0][0]).toBe('[jt-health:error]')
      expect(consoleSpy.mock.calls[0][1]).toBe('boom')
    } finally {
      consoleSpy.mockRestore()
    }
  })

  it('meldet Nicht-Error-Werte als String', () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(() => reportError('nur-text')).not.toThrow()
      expect(consoleSpy.mock.calls[0][1]).toBe('nur-text')
    } finally {
      consoleSpy.mockRestore()
    }
  })

  it('sendet Beacon bei gesetzter Report-URL (PII-frei, gekürzt)', async () => {
    vi.stubEnv('VITE_ERROR_REPORT_URL', 'https://monitor.example/err')
    const dispatch = vi.fn()
    vi.stubGlobal('window', { location: { href: 'http://localhost/x' }, dispatchEvent: dispatch })
    const beacon = vi.fn((_url: string, _blob: Blob) => true)
    vi.stubGlobal('navigator', { sendBeacon: beacon })
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      reportError(new Error('a'.repeat(600)), { where: 'test' })
      expect(beacon).toHaveBeenCalledOnce()
      const [url, blob] = beacon.mock.calls[0] as [string, Blob]
      expect(url).toBe('https://monitor.example/err')
      expect(blob.type).toBe('application/json')
      const payload = JSON.parse(await blob.text()) as { message: string; context: object }
      expect(payload.message).toHaveLength(500)
      expect(payload.context).toEqual({ where: 'test' })
      expect(dispatch).toHaveBeenCalledOnce()
    } finally {
      consoleSpy.mockRestore()
    }
  })

  it('fällt ohne sendBeacon auf fetch mit keepalive zurück', async () => {
    vi.stubEnv('VITE_ERROR_REPORT_URL', 'https://monitor.example/err')
    vi.stubGlobal('window', { location: { href: 'http://localhost/x' }, dispatchEvent: () => true })
    vi.stubGlobal('navigator', {})
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({ ok: true }) as Response)
    vi.stubGlobal('fetch', fetchMock)
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      reportError(new Error('fallback'))
      expect(fetchMock).toHaveBeenCalledOnce()
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
      expect(url).toBe('https://monitor.example/err')
      expect(init.keepalive).toBe(true)
      expect(init.method).toBe('POST')
    } finally {
      consoleSpy.mockRestore()
    }
  })
})
