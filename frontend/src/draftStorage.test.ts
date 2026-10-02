import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import {
  clearPatientDrafts,
  unlockDraftStorage,
  purgeExpiredDrafts,
  draftStorage,
  DRAFT_MAX_AGE_MS,
  PATIENT_DRAFT_PREFIX,
} from './draftStorage'
beforeEach(() => {
  const data: Record<string, string> = {}
  vi.stubGlobal(
    'localStorage',
    new Proxy(data, {
      get(target, name) {
        if (name === 'getItem') return (key: string) => target[key] ?? null
        if (name === 'setItem')
          return (key: string, value: string) => {
            target[key] = value
          }
        if (name === 'removeItem')
          return (key: string) => {
            delete target[key]
          }
        return target[name as string]
      },
    }),
  )
  unlockDraftStorage()
})
afterEach(() => {
  unlockDraftStorage()
  vi.unstubAllGlobals()
})
it('clears patient notes, branches, source and AI payloads but preserves preferences', () => {
  for (const suffix of ['', ':branch:123', ':source', ':generation'])
    localStorage.setItem(PATIENT_DRAFT_PREFIX + 'patient' + suffix, 'sensitive')
  localStorage.setItem('theme', 'dark')
  clearPatientDrafts()
  expect(Object.keys(localStorage).filter((key) => key.startsWith(PATIENT_DRAFT_PREFIX))).toEqual([])
  expect(localStorage.getItem('theme')).toBe('dark')
  expect(() => draftStorage.setItem(PATIENT_DRAFT_PREFIX + 'patient', 'late async write')).toThrow()
})
it('sweeps expired and malformed records without requiring patient pages to open', () => {
  const now = Date.now()
  localStorage.setItem(
    PATIENT_DRAFT_PREFIX + 'old',
    JSON.stringify({ text: 'old', savedAt: new Date(now - DRAFT_MAX_AGE_MS - 1).toISOString() }),
  )
  localStorage.setItem(PATIENT_DRAFT_PREFIX + 'bad', 'invalid')
  localStorage.setItem(PATIENT_DRAFT_PREFIX + 'fresh', JSON.stringify({ text: 'fresh', savedAt: now }))
  purgeExpiredDrafts(now)
  expect(localStorage.getItem(PATIENT_DRAFT_PREFIX + 'old')).toBeNull()
  expect(localStorage.getItem(PATIENT_DRAFT_PREFIX + 'bad')).toBeNull()
  expect(localStorage.getItem(PATIENT_DRAFT_PREFIX + 'fresh')).not.toBeNull()
})

it('rejects delayed draft writes belonging to a previous user after another login', () => {
  unlockDraftStorage({ organisation: 'Pilot', username: 'second' })
  expect(() => draftStorage.setItem(PATIENT_DRAFT_PREFIX + '["Pilot","first",1]', 'old')).toThrow()
  expect(() => draftStorage.setItem(PATIENT_DRAFT_PREFIX + '["Pilot","second",1]', 'new')).not.toThrow()
})
