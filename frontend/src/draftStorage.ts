/** Only patient drafts are cleared; UI preferences remain intact. */
export const PATIENT_DRAFT_PREFIX = 'jt-health:note-draft:'
export const LOGOUT_EVENT_KEY = 'jt-health:logout-event'
export const PILOT_MODE = import.meta.env.VITE_PILOT === 'true'
export const DRAFT_MAX_AGE_MS = (PILOT_MODE ? 1 : 30) * 86400000
let locked = false
let ownerPrefix: string | null = null
export const draftStorage = {
  getItem(key: string) {
    return locked ? null : localStorage.getItem(key)
  },
  setItem(key: string, value: string) {
    if (locked || (ownerPrefix !== null && !key.startsWith(ownerPrefix)))
      throw new Error('Sitzung beendet: Entwurf wird nicht lokal gespeichert')
    localStorage.setItem(key, value)
  },
  removeItem(key: string) {
    localStorage.removeItem(key)
  },
}
export function unlockDraftStorage(owner?: { organisation: string; username: string }) {
  locked = false
  ownerPrefix = owner
    ? PATIENT_DRAFT_PREFIX + JSON.stringify([owner.organisation, owner.username]).slice(0, -1) + ','
    : null
}
export function clearPatientDrafts(broadcast = true) {
  locked = true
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
