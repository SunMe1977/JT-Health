import { draftStorage } from '../draftStorage'
import { useEffect, useState } from 'react'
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
  const state = stored.key === key ? stored : read()
  if (stored.key !== key) setStored(state)
  const update = (text: string) => {
    let error = false
    try {
      if (text)
        draftStorage.setItem(
          key,
          JSON.stringify({
            text,
            savedAt: new Date().toISOString(),
            expiresAt: new Date(Date.now() + DRAFT_RETENTION_DAYS * 86400000).toISOString(),
          }),
        )
      else draftStorage.removeItem(key)
    } catch {
      error = true
    }
    setStored({ key, text, error })
  }
  useEffect(() => {
    if (!state.error || !state.text) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [state.error, state.text])
  return { text: state.text, update, error: state.error }
}
