import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, api, onUnauthenticated, roleLabel, waitForEvalRun } from './api'

function jsonResponse(body: unknown, status = 200, headers?: HeadersInit) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    json: async () => body,
  } as Response
}

/** Sequenz-Mock: jede fetch-Runde liefert die nächste Antwort. */
function stubFetchSequence(responses: Response[]) {
  const queue = [...responses]
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => {
    const next = queue.shift()
    if (!next) throw new Error('fetch-Mock: keine Antwort mehr in der Queue')
    return next
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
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
    expect(url).toBe('/api/v1/patients?page=0&size=6&q=m%C3%BCller')
  })

  it('patientsPage ohne q sendet keine q-Query', async () => {
    const fetchMock = stubFetch({ content: [] })
    await api.patientsPage(2, 10, '  ')
    const [url] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/v1/patients?page=2&size=10')
  })

  it('auditPage filtert action=ALL heraus', async () => {
    const fetchMock = stubFetch({ content: [] })
    await api.auditPage(1, 20, '', 'ALL')
    const [url] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/v1/audit?page=1&size=20')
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
    fetchMock.mockClear()
    await api.generateDocument(7, 'notizen', undefined, 42)
    expect(JSON.parse((fetchMock.mock.calls[0][1]?.body as string) ?? '')).toEqual({
      sourceNotes: 'notizen',
      promptVersionId: 42,
    })
  })

  it('generateDocument sendet Idempotency-Key (explizit oder erzeugt)', async () => {
    const fetchMock = stubFetch({})
    await api.generateDocument(7, 'notizen', undefined, undefined, 'key-123')
    expect((fetchMock.mock.calls[0][1]?.headers as Record<string, string>)['Idempotency-Key']).toBe('key-123')
    fetchMock.mockClear()
    await api.generateDocument(7, 'notizen')
    const auto = (fetchMock.mock.calls[0][1]?.headers as Record<string, string>)['Idempotency-Key']
    expect(auto).toMatch(/^[0-9a-f-]{36}$/)
    fetchMock.mockClear()
    await api.generateDocument(7, 'notizen')
    const auto2 = (fetchMock.mock.calls[0][1]?.headers as Record<string, string>)['Idempotency-Key']
    expect(auto2).not.toBe(auto)
  })

  it('wirft ApiError mit Server-Message bei 4xx', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse({ message: 'Fehleingabe' }, 400)),
    )
    await expect(api.me()).rejects.toMatchObject({ status: 400, message: 'Fehleingabe' })
  })

  it('setzt Content-Type automatisch bei JSON-Body', async () => {
    const fetchMock = stubFetchSequence([jsonResponse({ username: 'a' })])
    await api.login('a', 'b')
    const [, init] = fetchMock.mock.calls[0]
    expect((init?.headers as Record<string, string>)['Content-Type']).toBe('application/json')
  })

  it('401 triggert genau einen Refresh und wiederholt die Anfrage', async () => {
    const fetchMock = stubFetchSequence([
      jsonResponse({ message: 'abgelaufen' }, 401),
      jsonResponse({}, 200),
      jsonResponse({ username: 'therapeut' }, 200),
    ])
    const me = await api.me()
    expect(me).toMatchObject({ username: 'therapeut' })
    const urls = fetchMock.mock.calls.map(([url]) => url)
    expect(urls).toEqual(['/api/v1/auth/me', '/api/v1/auth/refresh', '/api/v1/auth/me'])
  })

  it('429 mit Retry-After wird einmal wiederholt', async () => {
    const fetchMock = stubFetchSequence([
      jsonResponse({}, 429, { 'Retry-After': '0' }),
      jsonResponse({ content: [] }, 200),
    ])
    const page = await api.patientsPage(0, 5)
    expect(page).toEqual({ content: [] })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('204 liefert undefined statt JSON-Parse', async () => {
    stubFetchSequence([jsonResponse(null, 204)])
    await expect(api.logout()).resolves.toBeUndefined()
  })

  it('myActivity baut Limit-Query nur bei Bedarf', async () => {
    const fetchMock = stubFetchSequence([jsonResponse([]), jsonResponse([])])
    await api.myActivity()
    await api.myActivity(7)
    const urls = fetchMock.mock.calls.map(([url]) => url)
    expect(urls).toEqual(['/api/v1/audit/my-activity', '/api/v1/audit/my-activity?limit=7'])
  })

  it('dashboardAppointments nutzt Default 30 Tage', async () => {
    const fetchMock = stubFetchSequence([jsonResponse([])])
    await api.dashboardAppointments()
    const [url] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/v1/dashboard/appointments?days=30')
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

  it('gibt FAILED-Läufe ohne Warten zurück', async () => {
    const failed = { runId: 'r1', status: 'FAILED' } as never
    const spy = vi.spyOn(api, 'evalRunStatus').mockResolvedValue(failed)
    try {
      await expect(waitForEvalRun('r1')).resolves.toBe(failed)
      expect(spy).toHaveBeenCalledTimes(1)
    } finally {
      spy.mockRestore()
    }
  })
})

describe('api.saveDocumentDraft', () => {
  const saved = {
    id: 7,
    patientId: 1,
    draftContent: 'meine Fassung',
    draftVersion: 3,
    draftUpdatedBy: 'therapeut',
    draftUpdatedAt: '2026-09-30T10:00:00',
  }

  it('schickt Text und erwartete Version (Versionsprüfung gegen Parallelbearbeitung)', async () => {
    const fetchMock = stubFetchSequence([jsonResponse(saved)])
    const result = await api.saveDocumentDraft(1, 7, 'meine Fassung', 2)

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('/api/v1/patients/1/documents/7/draft')
    expect((init as RequestInit).method).toBe('PUT')
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      content: 'meine Fassung',
      expectedVersion: 2,
    })
    expect(result.draftVersion).toBe(3)
  })

  it('übersetzt 409 in DraftConflictError mit dem Serverstand', async () => {
    stubFetchSequence([
      jsonResponse(
        {
          status: 409,
          error: 'DRAFT_CONFLICT',
          message: 'Der Entwurf wurde zwischenzeitlich geändert',
          serverContent: 'Fassung B',
          serverVersion: 4,
          serverUpdatedBy: 'drAnders',
          serverUpdatedAt: '2026-09-30T10:05:00',
          documentStatus: 'DRAFT',
        },
        409,
      ),
    ])

    await expect(api.saveDocumentDraft(1, 7, 'meine Fassung', 2)).rejects.toMatchObject({
      name: 'DraftConflictError',
      status: 409,
      conflict: {
        serverContent: 'Fassung B',
        serverVersion: 4,
        serverUpdatedBy: 'drAnders',
      },
    })
  })

  it('lässt andere Fehler als ApiError durch (403 bei fehlender Berechtigung)', async () => {
    stubFetchSequence([jsonResponse({ status: 403, message: 'Zugriff verweigert' }, 403)])

    await expect(api.saveDocumentDraft(1, 7, 'x', 0)).rejects.toBeInstanceOf(ApiError)
  })
})
