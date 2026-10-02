import { draftStorage, PILOT_MODE } from '../draftStorage'
import { newIdempotencyKey } from '../idempotency'
import { useEffect, useRef, useState } from 'react'
import { readDraft, DRAFT_RETENTION_DAYS } from './useNoteDraft'
export function useSourceDraft(key: string) {
  const read = () => {
    try {
      return { key, text: readDraft(key)?.text ?? '', error: false }
    } catch {
      return { key, text: '', error: true }
    }
  }
  const [stored, setStored] = useState(read)
  const sequence = useRef(0)
  const [pending, setPending] = useState(false)
  const state = stored.key === key ? stored : read()
  if (stored.key !== key) setStored(state)
  const update = async (text: string, keepOwn = false) => {
    const current = ++sequence.current
    setStored({ key, text, error: false })
    setPending(true)
    let error = false
    try {
      if (keepOwn && PILOT_MODE) {
        await draftStorage.refresh(key)
        const previous = draftStorage.getItem(key)
        if (previous)
          await draftStorage.setItem(`${key.replace(/:source$/, '')}:branch:${newIdempotencyKey()}`, previous)
      }
      if (text)
        await draftStorage.setItem(
          key,
          JSON.stringify({
            text,
            savedAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + DRAFT_RETENTION_DAYS * 86400000).toISOString(),
          }),
        )
      else await draftStorage.removeItem(key)
    } catch {
      error = true
    }
    if (current === sequence.current) {
      setStored({ key, text, error })
      setPending(false)
    }
  }
  useEffect(() => {
    if ((!state.error && !pending) || !state.text) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [state.error, state.text, pending])
  return { text: state.text, update, error: state.error, pending, retry: () => update(state.text, true) }
}
