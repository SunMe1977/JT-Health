import { useSyncExternalStore } from 'react'
import { workflowDe, workflowEn, pilotWorkflow } from './i18n/workflow'
import { de } from './i18n/de'
import { en } from './i18n/en'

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

const DICTS: Partial<Record<Lang, Record<string, string>>> = { de, en }
const loaders: Partial<Record<Lang, () => Promise<Record<string, string>>>> = {
  hi: () => import('./i18n/hi').then((module) => module.hi),
  es: () => import('./i18n/es').then((module) => module.es),
  fr: () => import('./i18n/fr').then((module) => module.fr),
  ar: () => import('./i18n/ar').then((module) => module.ar),
  bn: () => import('./i18n/bn').then((module) => module.bn),
  pt: () => import('./i18n/pt').then((module) => module.pt),
  ru: () => import('./i18n/ru').then((module) => module.ru),
  ur: () => import('./i18n/ur').then((module) => module.ur),
  id: () => import('./i18n/id').then((module) => module.id),
  ja: () => import('./i18n/ja').then((module) => module.ja),
  pa: () => import('./i18n/pa').then((module) => module.pa),
  mr: () => import('./i18n/mr').then((module) => module.mr),
  te: () => import('./i18n/te').then((module) => module.te),
  tr: () => import('./i18n/tr').then((module) => module.tr),
  ta: () => import('./i18n/ta').then((module) => module.ta),
  vi: () => import('./i18n/vi').then((module) => module.vi),
  ko: () => import('./i18n/ko').then((module) => module.ko),
  it: () => import('./i18n/it').then((module) => module.it),
  pl: () => import('./i18n/pl').then((module) => module.pl),
  uk: () => import('./i18n/uk').then((module) => module.uk),
  nl: () => import('./i18n/nl').then((module) => module.nl),
  ro: () => import('./i18n/ro').then((module) => module.ro),
  zh: () => import('./i18n/zh').then((module) => module.zh),
}
const loading = new Map<Lang, Promise<void>>()
export function loadLanguage(lang: Lang): Promise<void> {
  if (DICTS[lang]) return Promise.resolve()
  if (!loading.has(lang)) {
    loading.set(
      lang,
      loaders[lang]!()
        .then((dict) => {
          DICTS[lang] = dict
          emit()
        })
        .finally(() => loading.delete(lang)),
    )
  }
  return loading.get(lang)!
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
let revision = 0

function emit() {
  revision++
  listeners.forEach((l) => l())
}

export function getLang(): Lang {
  return current
}

export function setLang(lang: Lang): void {
  if (current === lang) return
  current = lang
  void loadLanguage(lang).catch(() => undefined)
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
  let text =
    pilotWorkflow(key, current === 'de') ??
    dict[key] ??
    (current === 'de' ? workflowDe[key] : workflowEn[key]) ??
    de[key] ??
    key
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
    () => revision,
  )
  return t
}

/** For tests: all dictionaries (key parity is enforced in i18n.test.ts). */
export async function allDicts(): Promise<Record<Lang, Record<string, string>>> {
  await Promise.all(ALL_CODES.map(loadLanguage))
  return DICTS as Record<Lang, Record<string, string>>
}

void loadLanguage(current).catch(() => undefined)
