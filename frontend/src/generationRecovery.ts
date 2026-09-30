import type { GenerationPayload } from './idempotency'
export interface GenerationAttempt {
  key: string
  payload: GenerationPayload
  savedAt: number
}
export function readGeneration(key: string): GenerationAttempt | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (!value) return null
    if (!Number.isFinite(value.savedAt) || Date.now() - value.savedAt > 30 * 86400000) {
      localStorage.removeItem(key)
      return null
    }
    if (
      typeof value.key !== 'string' ||
      !/^[a-f0-9-]{36}$/i.test(value.key) ||
      typeof value.payload?.notes !== 'string' ||
      value.payload.notes.length > 20000 ||
      (value.payload.model != null && typeof value.payload.model !== 'string') ||
      (value.payload.promptVersionId != null && !Number.isSafeInteger(value.payload.promptVersionId))
    )
      return null
    return value
  } catch {
    return null
  }
}
export function writeGeneration(key: string, attempt: GenerationAttempt | null) {
  if (attempt) localStorage.setItem(key, JSON.stringify(attempt))
  else localStorage.removeItem(key)
}
