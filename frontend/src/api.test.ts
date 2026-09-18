import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, api, onUnauthenticated, roleLabel, waitForEvalRun } from './api'

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(),
    json: async () => body,
  } as Response
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('roleLabel', () => {
  it('mappt alle Rollen auf deutsche Labels', () => {
    expect(roleLabel('ADMIN')).toBe('Admin')
    expect(roleLabel('THERAPIST')).toBe('Therapeut')
    expect(roleLabel('MITARBEITER')).toBe('Mitarbeiter')
  })
})

describe('ApiError', () => {
  it('trägt Status, Message und Namen', () => {
    const err = new ApiError(404, 'Nicht gefunden')
    expect(err).toBeInstanceOf(Error)
    expect(err.name).toBe('ApiError')
    expect(err.status).toBe(404)
    expect(err.message).toBe('Nicht gefunden')
  })
})

describe('onUnauthenticated', () => {
  it('unsubscribe entfernt den Listener ohne Fehler', () => {
    const listener = vi.fn()
    const unsubscribe = onUnauthenticated(listener)
    expect(typeof unsubscribe).toBe('function')
    expect(() => unsubscribe()).not.toThrow()
    expect(() => unsubscribe()).not.toThrow()
  })
})

describe('api URL- und Body-Bau', () => {
  function stubFetch(body: unknown, status = 200) {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => jsonResponse(body, status))
    vi.stubGlobal('fetch', fetchMock)
    return fetchMock
  }

  it('patientsPage trimmt q und hängt page/size an', async () => {
    const fetchMock = stubFetch({ content: [] })
    await api.patientsPage(0, 6, '  müller ')
    expect(fetchMock).toHaveBeenCalledOnce()
    const [url] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/patients?page=0&size=6&q=m%C3%BCller')
  })

  it('patientsPage ohne q sendet keine q-Query', async () => {
    const fetchMock = stubFetch({ content: [] })
    await api.patientsPage(2, 10, '  ')
    const [url] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/patients?page=2&size=10')
  })

  it('auditPage filtert action=ALL heraus', async () => {
    const fetchMock = stubFetch({ content: [] })
    await api.auditPage(1, 20, '', 'ALL')
    const [url] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/audit?page=1&size=20')
  })

  it('generateDocument sendet Modell nur wenn gesetzt', async () => {
    const fetchMock = stubFetch({})
    await api.generateDocument(7, 'notizen')
    expect(JSON.parse((fetchMock.mock.calls[0][1]?.body as string) ?? '')).toEqual({
      sourceNotes: 'notizen',
    })
    fetchMock.mockClear()
    await api.generateDocument(7, 'notizen', 'mymodel')
    expect(JSON.parse((fetchMock.mock.calls[0][1]?.body as string) ?? '')).toEqual({
      sourceNotes: 'notizen',
      model: 'mymodel',
    })
  })

  it('wirft ApiError mit Server-Message bei 4xx', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ message: 'Fehleingabe' }, 400)),
    )
    await expect(api.me()).rejects.toMatchObject({ status: 400, message: 'Fehleingabe' })
  })
})

describe('waitForEvalRun', () => {
  it('gibt abgeschlossene Läufe direkt zurück', async () => {
    const done = { runId: 'r1', status: 'SUCCEEDED' } as never
    const spy = vi.spyOn(api, 'evalRunStatus').mockResolvedValue(done)
    try {
      await expect(waitForEvalRun('r1')).resolves.toBe(done)
      expect(spy).toHaveBeenCalledTimes(1)
    } finally {
      spy.mockRestore()
    }
  })

  it('wirft bei Überschreitung des Timeouts', async () => {
    const running = { runId: 'r1', status: 'RUNNING' } as never
    const spy = vi.spyOn(api, 'evalRunStatus').mockResolvedValue(running)
    try {
      await expect(waitForEvalRun('r1', -1)).rejects.toThrow('Evaluierung dauert zu lange')
    } finally {
      spy.mockRestore()
    }
  })
})
