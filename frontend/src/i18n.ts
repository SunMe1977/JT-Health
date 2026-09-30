import { useSyncExternalStore } from 'react'
import { workflowDe, workflowEn } from './i18n/workflow'
import { de } from './i18n/de'
import { en } from './i18n/en'
import { hi } from './i18n/hi'
import { es } from './i18n/es'
import { fr } from './i18n/fr'
import { ar } from './i18n/ar'
import { bn } from './i18n/bn'
import { pt } from './i18n/pt'
import { ru } from './i18n/ru'
import { ur } from './i18n/ur'
import { id } from './i18n/id'
import { ja } from './i18n/ja'
import { pa } from './i18n/pa'
import { mr } from './i18n/mr'
import { te } from './i18n/te'
import { tr } from './i18n/tr'
import { ta } from './i18n/ta'
import { vi } from './i18n/vi'
import { ko } from './i18n/ko'
import { it } from './i18n/it'
import { pl } from './i18n/pl'
import { uk } from './i18n/uk'
import { nl } from './i18n/nl'
import { ro } from './i18n/ro'
import { zh } from './i18n/zh'

/**
 * Minimal i18n runtime (no dependencies): typed language, dictionary lookup
 * with German fallback, `{var}` interpolation, persistence, React binding.
 * Default and fallback language is German (existing product language, E2E).
 */

export type Lang =
  | 'de'
  | 'en'
  | 'zh'
  | 'hi'
  | 'es'
  | 'fr'
  | 'ar'
  | 'bn'
  | 'pt'
  | 'ru'
  | 'ur'
  | 'id'
  | 'ja'
  | 'pa'
  | 'mr'
  | 'te'
  | 'tr'
  | 'ta'
  | 'vi'
  | 'ko'
  | 'it'
  | 'pl'
  | 'uk'
  | 'nl'
  | 'ro'

export const LANGS: { code: Lang; label: string }[] = [
  { code: 'de', label: 'Deutsch' },
  { code: 'en', label: 'English' },
  { code: 'zh', label: '中文' },
  { code: 'hi', label: 'हिन्दी' },
  { code: 'es', label: 'Español' },
  { code: 'fr', label: 'Français' },
  { code: 'ar', label: 'العربية' },
  { code: 'bn', label: 'বাংলা' },
  { code: 'pt', label: 'Português' },
  { code: 'ru', label: 'Русский' },
  { code: 'ur', label: 'اردو' },
  { code: 'id', label: 'Bahasa Indonesia' },
  { code: 'ja', label: '日本語' },
  { code: 'pa', label: 'ਪੰਜਾਬੀ' },
  { code: 'mr', label: 'मराठी' },
  { code: 'te', label: 'తెలుగు' },
  { code: 'tr', label: 'Türkçe' },
  { code: 'ta', label: 'தமிழ்' },
  { code: 'vi', label: 'Tiếng Việt' },
  { code: 'ko', label: '한국어' },
  { code: 'it', label: 'Italiano' },
  { code: 'pl', label: 'Polski' },
  { code: 'uk', label: 'Українська' },
  { code: 'nl', label: 'Nederlands' },
  { code: 'ro', label: 'Română' },
]

export const LOCALES: Record<Lang, string> = {
  de: 'de-DE',
  en: 'en-US',
  zh: 'zh-CN',
  hi: 'hi-IN',
  es: 'es-ES',
  fr: 'fr-FR',
  ar: 'ar-SA',
  bn: 'bn-BD',
  pt: 'pt-BR',
  ru: 'ru-RU',
  ur: 'ur-PK',
  id: 'id-ID',
  ja: 'ja-JP',
  pa: 'pa-IN',
  mr: 'mr-IN',
  te: 'te-IN',
  tr: 'tr-TR',
  ta: 'ta-IN',
  vi: 'vi-VN',
  ko: 'ko-KR',
  it: 'it-IT',
  pl: 'pl-PL',
  uk: 'uk-UA',
  nl: 'nl-NL',
  ro: 'ro-RO',
}

const DICTS: Record<Lang, Record<string, string>> = {
  de,
  en,
  zh,
  hi,
  es,
  fr,
  ar,
  bn,
  pt,
  ru,
  ur,
  id,
  ja,
  pa,
  mr,
  te,
  tr,
  ta,
  vi,
  ko,
  it,
  pl,
  uk,
  nl,
  ro,
}

const STORAGE_KEY = 'jth-lang'

const ALL_CODES: Lang[] = [
  'de',
  'en',
  'zh',
  'hi',
  'es',
  'fr',
  'ar',
  'bn',
  'pt',
  'ru',
  'ur',
  'id',
  'ja',
  'pa',
  'mr',
  'te',
  'tr',
  'ta',
  'vi',
  'ko',
  'it',
  'pl',
  'uk',
  'nl',
  'ro',
]

function storedLang(): Lang {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw && (ALL_CODES as string[]).includes(raw)) return raw as Lang
  } catch {
    /* ignore (SSR/tests without storage) */
  }
  return 'de'
}

let current: Lang = storedLang()
const listeners = new Set<() => void>()

function emit() {
  listeners.forEach((l) => l())
}

export function getLang(): Lang {
  return current
}

export function setLang(lang: Lang): void {
  if (current === lang) return
  current = lang
  try {
    localStorage.setItem(STORAGE_KEY, lang)
  } catch {
    /* ignore */
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang
  }
  emit()
}

/** Dictionary lookup with German fallback; supports `{var}` interpolation. */
export function t(key: string, vars?: Record<string, string | number>): string {
  const dict = DICTS[current] ?? de
  let text = dict[key] ?? (current === 'de' ? workflowDe[key] : workflowEn[key]) ?? de[key] ?? key
  if (vars) {
    for (const [name, value] of Object.entries(vars)) {
      text = text.split(`{${name}}`).join(String(value))
    }
  }
  return text
}

/** React binding: re-renders on language change. */
export function useT(): (key: string, vars?: Record<string, string | number>) => string {
  useSyncExternalStore(
    (notify) => {
      listeners.add(notify)
      return () => {
        listeners.delete(notify)
      }
    },
    () => current,
  )
  return t
}

/** For tests: all dictionaries (key parity is enforced in i18n.test.ts). */
export function allDicts(): Record<Lang, Record<string, string>> {
  return DICTS
}
