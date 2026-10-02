import { serverDrafts } from './serverDrafts'
/** Pilot drafts remain on the authenticated server; the browser holds only a memory cache. */
export const PATIENT_DRAFT_PREFIX = 'jt-health:note-draft:'
export const LOGOUT_EVENT_KEY = 'jt-health:logout-event'
export const PILOT_MODE = import.meta.env.VITE_PILOT === 'true'
export const DRAFT_MAX_AGE_MS = (PILOT_MODE ? 1 : 30) * 86400000
let locked = PILOT_MODE
let ownerPrefix: string | null = null
export const draftStorage = {
  refreshAll() {
    if (PILOT_MODE) return serverDrafts.refreshAll()
  },
  refresh(key: string) {
    if (PILOT_MODE) return serverDrafts.refresh(key)
  },
  getItem(key: string) {
    return locked ? null : PILOT_MODE ? serverDrafts.getItem(key) : localStorage.getItem(key)
  },
  setItem(key: string, value: string) {
    if (locked || (ownerPrefix !== null && !key.startsWith(ownerPrefix)))
      throw new Error('Sitzung beendet: Entwurf wird nicht lokal gespeichert')
    if (PILOT_MODE) return serverDrafts.setItem(key, value)
    localStorage.setItem(key, value)
  },
  removeItem(key: string) {
    if (locked || (ownerPrefix !== null && !key.startsWith(ownerPrefix))) return
    if (PILOT_MODE) return serverDrafts.setItem(key, null)
    localStorage.removeItem(key)
  },
  keys() {
    return PILOT_MODE
      ? serverDrafts.keys()
      : Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter(
          (key): key is string => key !== null,
        )
  },
}
export function unlockDraftStorage(owner?: { organisation: string; username: string }) {
  if (PILOT_MODE) {
    // Pilot activation does not retain legacy cleartext browser copies.
    for (const key of Object.keys(localStorage))
      if (key.startsWith(PATIENT_DRAFT_PREFIX)) localStorage.removeItem(key)
  }
  locked = false
  ownerPrefix = owner
    ? PATIENT_DRAFT_PREFIX + JSON.stringify([owner.organisation, owner.username]).slice(0, -1) + ','
    : null
}
export function clearPatientDrafts(broadcast = true) {
  locked = true
  serverDrafts.clear()
  try {
    for (const key of Object.keys(localStorage))
      if (key.startsWith(PATIENT_DRAFT_PREFIX)) localStorage.removeItem(key)
    if (broadcast) localStorage.setItem(LOGOUT_EVENT_KEY, crypto.randomUUID())
  } catch {
    /* Storage may be disabled; writes remain locked. */
  }
}
export function purgeExpiredDrafts(now = Date.now()) {
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(PATIENT_DRAFT_PREFIX)) continue
      try {
        const value = JSON.parse(localStorage.getItem(key) ?? 'null')
        const saved = typeof value?.savedAt === 'number' ? value.savedAt : Date.parse(value?.savedAt)
        const expires = Date.parse(value?.expiresAt)
        if (
          !Number.isFinite(saved) ||
          saved > now ||
          now - saved >= DRAFT_MAX_AGE_MS ||
          (Number.isFinite(expires) && expires <= now)
        )
          localStorage.removeItem(key)
      } catch {
        localStorage.removeItem(key)
      }
    }
  } catch {
    /* Hooks surface unavailable storage when a user edits. */
  }
}
