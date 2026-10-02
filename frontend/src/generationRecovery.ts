import { draftStorage, DRAFT_MAX_AGE_MS } from './draftStorage'
import type { GenerationPayload } from './idempotency'
export interface GenerationAttempt {
  key: string
  payload: GenerationPayload
  savedAt: number
}
export function readGeneration(key: string): GenerationAttempt | null {
  try {
    const value = JSON.parse(draftStorage.getItem(key) ?? 'null')
    if (!value) return null
    if (!Number.isFinite(value.savedAt) || Date.now() - value.savedAt > DRAFT_MAX_AGE_MS) {
      void Promise.resolve(draftStorage.removeItem(key)).catch(() => undefined)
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
export async function writeGeneration(key: string, attempt: GenerationAttempt | null) {
  if (attempt) await draftStorage.setItem(key, JSON.stringify(attempt))
  else await draftStorage.removeItem(key)
}
