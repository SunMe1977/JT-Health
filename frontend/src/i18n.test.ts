import { describe, expect, it } from 'vitest'
import { allDicts, LANGS } from './i18n'

const LANG_CODES = LANGS.map((l) => l.code)

/** Every key must exist in German and in every language, non-empty. */
describe('i18n dictionaries', () => {
  it('covers 25 languages', () => {
    expect(LANGS).toHaveLength(25)
  })

  it('key parity across all languages', async () => {
    const dicts = await allDicts()
    const deKeys = Object.keys(dicts.de).sort()
    expect(deKeys.length).toBeGreaterThan(0)
    for (const lang of LANG_CODES) {
      const keys = Object.keys(dicts[lang]).sort()
      const missing = deKeys.filter((k) => !keys.includes(k))
      const extra = keys.filter((k) => !deKeys.includes(k))
      expect(missing, `${lang} missing keys`).toEqual([])
      expect(extra, `${lang} extra keys`).toEqual([])
    }
  })

  it('no empty values', async () => {
    for (const [lang, dict] of Object.entries(await allDicts())) {
      for (const [key, value] of Object.entries(dict)) {
        expect(value.trim().length, `${lang}:${key}`).toBeGreaterThan(0)
      }
    }
  })
})
