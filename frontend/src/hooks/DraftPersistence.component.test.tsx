// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { readDraft, useNoteDraft } from './useNoteDraft'
import { useSourceDraft } from './useSourceDraft'
import { getLang, setLang, t } from '../i18n'
beforeEach(() => {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
    removeItem: (k: string) => data.delete(k),
    key: (i: number) => [...data.keys()][i],
    get length() {
      return data.size
    },
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
  setLang('de')
})
it('serialisiert gleichzeitige Tabs und erhält die Konfliktfassung', async () => {
  let chain = Promise.resolve<unknown>(undefined)
  vi.stubGlobal('navigator', {
    locks: {
      request: (_key: string, _options: unknown, callback: () => boolean) => {
        const next = chain.then(callback)
        chain = next
        return next
      },
    },
  })
  const a = renderHook(() => useNoteDraft('same')),
    b = renderHook(() => useNoteDraft('same'))
  await act(async () => {
    await Promise.all([a.result.current.update('A'), b.result.current.update('B')])
  })
  expect(readDraft('same')?.text).toBe('A')
  expect(b.result.current.conflict).toBe(true)
  const variants = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter((k) =>
    k.includes(':branch:'),
  )
  expect(variants.some((k) => readDraft(k)?.text === 'B')).toBe(true)
})
it('entfernt abgelaufene Entwürfe, bewahrt ältere ohne Ablaufdatum', () => {
  localStorage.setItem('expired', JSON.stringify({ text: 'alt', expiresAt: '2000-01-01T00:00:00Z' }))
  localStorage.setItem('legacy', JSON.stringify({ text: 'ohne Datum' }))
  expect(readDraft('expired')).toBeNull()
  expect(localStorage.getItem('expired')).toBeNull()
  expect(readDraft('legacy')?.text).toBe('ohne Datum')
})
it('stellt KI-Eingaben getrennt nach Patient wieder her', async () => {
  const view = renderHook(({ key }) => useSourceDraft(key), { initialProps: { key: 'patient-a' } })
  await act(async () => {
    await view.result.current.update('A')
  })
  view.rerender({ key: 'patient-b' })
  expect(view.result.current.text).toBe('')
  await act(async () => {
    await view.result.current.update('B')
  })
  view.rerender({ key: 'patient-a' })
  expect(view.result.current.text).toBe('A')
})
it('integriert Workflow-Texte in den Sprachwechsel', () => {
  setLang('en')
  expect(getLang()).toBe('en')
  expect(t('workflow.text5')).toBe('New note')
  setLang('de')
  expect(t('workflow.text5')).toBe('Neue Notiz')
})

it('überspringt überholte Warteschlangeneinträge und schreibt die letzte Fassung', async () => {
  const request = vi.fn((_key: string, _options: unknown, callback: () => boolean) =>
    Promise.resolve(callback()),
  )
  vi.stubGlobal('navigator', { locks: { request } })
  const view = renderHook(() => useNoteDraft('queue'))
  await act(async () => {
    await Promise.all([
      view.result.current.update('A'),
      view.result.current.update('AB'),
      view.result.current.update('ABC'),
    ])
  })
  expect(request).toHaveBeenCalledOnce()
  expect(readDraft('queue')?.text).toBe('ABC')
})

it('beendet eine blockierte Tab-Sperre nach fünf Sekunden und erhält den Text', async () => {
  vi.useFakeTimers()
  vi.stubGlobal('navigator', {
    locks: {
      request: (_key: string, options: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
        }),
    },
  })
  const view = renderHook(() => useNoteDraft('locked'))
  let operation!: Promise<boolean>
  await act(async () => {
    operation = view.result.current.update('Nicht verlieren')
    await Promise.resolve()
  })
  expect(view.result.current.pending).toBe(true)
  await act(async () => {
    await vi.advanceTimersByTimeAsync(5000)
    expect(await operation).toBe(false)
  })
  expect(view.result.current.pending).toBe(false)
  expect(view.result.current.storageError).toBe(true)
  expect(view.result.current.text).toBe('Nicht verlieren')
  expect(localStorage.length).toBe(1)
})

it('übernimmt eine gültige Speicher-ID beim Wiederherstellen und bereinigt ungültige Metadaten', async () => {
  localStorage.setItem(
    'invalid',
    JSON.stringify({ text: 'Erhalten', savedAt: { bad: true }, expiresAt: 42, requestKey: 7 }),
  )
  expect(readDraft('invalid')).toEqual({
    text: 'Erhalten',
    savedAt: undefined,
    expiresAt: undefined,
    requestKey: undefined,
  })
  localStorage.setItem('primitive', 'false')
  expect(() => readDraft('primitive')).toThrow()
  const view = renderHook(() => useNoteDraft('restore'))
  const key = '12345678-1234-1234-1234-123456789012'
  await act(async () => {
    await view.result.current.update('Wiederhergestellt', true, key)
  })
  expect(readDraft('restore')?.requestKey).toBe(key)
})
