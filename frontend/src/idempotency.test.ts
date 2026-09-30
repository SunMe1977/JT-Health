import { describe, expect, it } from 'vitest'
import { newIdempotencyKey, sameGenerationPayload } from './idempotency'

describe('newIdempotencyKey', () => {
  it('erzeugt UUID-formatierte Schlüssel', () => {
    expect(newIdempotencyKey()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/)
  })

  it('erzeugt eindeutige Schlüssel pro Auftrag', () => {
    const keys = new Set(Array.from({ length: 100 }, () => newIdempotencyKey()))
    expect(keys.size).toBe(100)
  })
})

describe('sameGenerationPayload', () => {
  it('erkennt identische Aufträge (undefined ≙ fehlend)', () => {
    expect(
      sameGenerationPayload({ notes: 'a', model: undefined, promptVersionId: undefined }, { notes: 'a' }),
    ).toBe(true)
    expect(
      sameGenerationPayload(
        { notes: 'a', model: 'm', promptVersionId: 3 },
        { notes: 'a', model: 'm', promptVersionId: 3 },
      ),
    ).toBe(true)
  })

  it('meldet geänderten Inhalt (neuer Schlüssel nötig)', () => {
    expect(sameGenerationPayload({ notes: 'a' }, { notes: 'b' })).toBe(false)
    expect(sameGenerationPayload({ notes: 'a', model: 'm1' }, { notes: 'a', model: 'm2' })).toBe(false)
    expect(sameGenerationPayload({ notes: 'a', promptVersionId: 1 }, { notes: 'a' })).toBe(false)
    expect(sameGenerationPayload(null, { notes: 'a' })).toBe(false)
    expect(sameGenerationPayload({ notes: 'a' }, null)).toBe(false)
  })
})
