import { draftStorage, DRAFT_MAX_AGE_MS } from '../draftStorage'
import { useEffect, useRef, useState } from 'react'
import { newIdempotencyKey } from '../idempotency'

export const DRAFT_RETENTION_DAYS = DRAFT_MAX_AGE_MS / 86400000
export const DRAFT_PREFIX = 'jt-health:note-draft:'
export type StoredDraft = { text: string; savedAt?: string; expiresAt?: string; requestKey?: string }
const validKey = (key: unknown): key is string =>
  typeof key === 'string' && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(key)
const validDate = (value: unknown): value is string =>
  typeof value === 'string' && Number.isFinite(Date.parse(value))
export function noteDraftKey(organisation: string, username: string, patientId: number) {
  return `${DRAFT_PREFIX}${JSON.stringify([organisation, username, patientId])}`
}
export function readDraft(key: string) {
  const raw = draftStorage.getItem(key)
  const saved = JSON.parse(raw ?? 'null')
  if (saved === null) return null
  if (typeof saved !== 'object' || Array.isArray(saved) || typeof saved.text !== 'string')
    throw new Error('invalid draft')
  if (validDate(saved.expiresAt) && Date.parse(saved.expiresAt) <= Date.now()) {
    draftStorage.removeItem(key)
    return null
  }
  return {
    text: saved.text,
    savedAt: validDate(saved.savedAt) ? saved.savedAt : undefined,
    expiresAt: validDate(saved.expiresAt) ? saved.expiresAt : undefined,
    requestKey: validKey(saved.requestKey) ? saved.requestKey : undefined,
  } satisfies StoredDraft
}

/** Mount with key=storageKey. Unique recovery journals retain concurrent versions. */
export function useNoteDraft(storageKey: string) {
  const branch = useRef(`${storageKey}:branch:${newIdempotencyKey()}`)
  const lastStored = useRef<string | null>(null)
  const [conflict, setConflict] = useState(false)
  const [pending, setPending] = useState(false)
  const [draft, setDraft] = useState(() => {
    try {
      const saved = readDraft(storageKey)
      lastStored.current = draftStorage.getItem(storageKey)
      return {
        text: saved?.text ?? '',
        savedAt: saved?.savedAt ?? null,
        requestKey: saved?.requestKey ?? newIdempotencyKey(),
        storageError: false,
      }
    } catch {
      return { text: '', savedAt: null as string | null, requestKey: newIdempotencyKey(), storageError: true }
    }
  })
  const current = useRef(draft)
  const queue = useRef<Promise<boolean>>(Promise.resolve(true))
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    const changed = (event: StorageEvent) => {
      if ((event.key === storageKey || event.key === null) && event.newValue !== lastStored.current)
        setConflict(true)
    }
    window.addEventListener('storage', changed)
    return () => {
      mounted.current = false
      window.removeEventListener('storage', changed)
    }
  }, [storageKey])

  const update = (text: string, overwrite = false, restoredKey?: string): Promise<boolean> => {
    const next = {
      text,
      savedAt: new Date().toISOString(),
      requestKey: validKey(restoredKey)
        ? restoredKey
        : text.trim() === current.current.text.trim()
          ? current.current.requestKey
          : newIdempotencyKey(),
      storageError: false,
    }
    current.current = next
    setDraft(next)
    const raw = text
      ? JSON.stringify({
          ...next,
          expiresAt: new Date(Date.now() + DRAFT_RETENTION_DAYS * 86400000).toISOString(),
        })
      : null
    try {
      if (raw) draftStorage.setItem(branch.current, raw)
    } catch {
      setDraft({ ...next, savedAt: null, storageError: true })
      return Promise.resolve(false)
    }
    const commit = () => {
      if (current.current !== next) return true
      try {
        if (overwrite) {
          const previous = draftStorage.getItem(storageKey)
          if (previous && previous !== raw)
            draftStorage.setItem(`${storageKey}:branch:${newIdempotencyKey()}`, previous)
        }
        if (!overwrite && draftStorage.getItem(storageKey) !== lastStored.current) {
          if (mounted.current) setConflict(true)
          return false
        }
        if (raw) draftStorage.setItem(storageKey, raw)
        else draftStorage.removeItem(storageKey)
        lastStored.current = raw
        // A fallback browser retains the unique recovery copy; it cannot offer an atomic lock.
        if ((navigator.locks && current.current === next) || !raw) draftStorage.removeItem(branch.current)
        if (mounted.current) {
          setConflict(false)
          if (current.current === next) setDraft(next)
        }
        return true
      } catch {
        if (mounted.current) setDraft((previous) => ({ ...previous, savedAt: null, storageError: true }))
        return false
      }
    }
    if (!navigator.locks) return Promise.resolve(commit())
    setPending(true)
    const operation = queue.current
      .then(async () => {
        if (current.current !== next) return true
        const controller = new AbortController()
        const timer = setTimeout(() => controller.abort(), 5000)
        try {
          return await navigator.locks.request(storageKey, { signal: controller.signal }, commit)
        } finally {
          clearTimeout(timer)
        }
      })
      .catch(() => {
        if (mounted.current) setDraft((previous) => ({ ...previous, savedAt: null, storageError: true }))
        return false
      })
    queue.current = operation
    void operation.then(() => {
      if (mounted.current && queue.current === operation) setPending(false)
    })
    return operation
  }

  const loadLatest = () => {
    try {
      const saved = readDraft(storageKey)
      lastStored.current = draftStorage.getItem(storageKey)
      const next = {
        text: saved?.text ?? '',
        savedAt: saved?.savedAt ?? null,
        requestKey: saved?.requestKey ?? newIdempotencyKey(),
        storageError: false,
      }
      current.current = next
      queue.current = Promise.resolve(true)
      setDraft(next)
      setConflict(false)
    } catch {
      setDraft((previous) => ({ ...previous, storageError: true }))
    }
  }
  return {
    ...draft,
    conflict,
    pending,
    update,
    loadLatest,
    flush: () => queue.current,
    requestKeyNow: () => current.current.requestKey,
  }
}
