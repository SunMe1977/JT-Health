import { useState } from 'react'
import { readDraft, DRAFT_RETENTION_DAYS, type StoredDraft } from '../hooks/useNoteDraft'
import { useT, getLang, LOCALES } from '../i18n'
type Entry = StoredDraft & { key: string }
export function DraftManager({
  storageKey,
  restore,
  disabled = false,
}: {
  storageKey: string
  restore: (draft: StoredDraft) => Promise<boolean>
  disabled?: boolean
}) {
  const t = useT()
  const [items, setItems] = useState<Entry[]>([])
  const [error, setError] = useState(false)
  const [damaged, setDamaged] = useState(0)
  const [deleting, setDeleting] = useState<string | null>(null)
  const [restoring, setRestoring] = useState<Entry | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [query, setQuery] = useState('')
  const refresh = () => {
    try {
      const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter(
        (key): key is string => !!key && key.startsWith(`${storageKey}:branch:`),
      )
      let invalid = 0
      const entries: Entry[] = []
      for (const key of keys) {
        try {
          const draft = readDraft(key)
          if (draft) entries.push({ key, ...draft })
        } catch {
          invalid++
        }
      }
      entries.sort(
        (a, b) => Date.parse(b.savedAt ?? '') - Date.parse(a.savedAt ?? '') || a.key.localeCompare(b.key),
      )
      // Undated legacy versions follow dated versions.
      entries.sort((a, b) => Number(Boolean(b.savedAt)) - Number(Boolean(a.savedAt)))
      setItems(entries)
      setDamaged(invalid)
      setError(false)
    } catch {
      setError(true)
    }
  }
  const date = (value?: string) =>
    value ? new Date(value).toLocaleString(LOCALES[getLang()]) : t('workflow.unknownDate')
  const matches = items.filter((item) =>
    item.text.toLocaleLowerCase().includes(query.toLocaleLowerCase().trim()),
  )
  return (
    <details
      onToggle={(event) => {
        if (event.currentTarget.open) refresh()
      }}
    >
      <summary>{t('workflow.drafts')}</summary>
      <p>{t('workflow.retention', { days: DRAFT_RETENTION_DAYS })}</p>
      <label>
        {t('workflow.searchDrafts')}
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <button type="button" className="secondary" disabled={busy} onClick={refresh}>
        {t('workflow.refreshDrafts')}
      </button>
      {error && <p role="alert">{t('workflow.storageError')}</p>}
      {damaged > 0 && <p role="status">{t('workflow.damagedDrafts', { count: damaged })}</p>}
      {message && <p role="status">{message}</p>}
      {!error && matches.length === 0 && <p>{t(query ? 'workflow.noMatches' : 'workflow.noVariants')}</p>}
      {matches.map((item) => (
        <article key={item.key} className="hint-bar" aria-label={date(item.savedAt)}>
          <p>{date(item.savedAt)}</p>
          {item.expiresAt && <p className="muted">{t('workflow.expires', { date: date(item.expiresAt) })}</p>}
          <pre
            tabIndex={0}
            style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: 140, overflow: 'auto' }}
          >
            {item.text}
          </pre>
          <button
            type="button"
            disabled={disabled || busy}
            onClick={() => {
              setRestoring(item)
              setDeleting(null)
              setMessage('')
            }}
          >
            {t('workflow.restoreVariant')}
          </button>
          <button
            type="button"
            className="secondary"
            disabled={disabled || busy}
            onClick={() => {
              setDeleting(item.key)
              setRestoring(null)
            }}
          >
            {t('workflow.deleteVariant')}
          </button>
          {restoring?.key === item.key && (
            <div role="group" aria-label={t('workflow.confirmRestore')}>
              <p>{t('workflow.confirmRestore')}</p>
              <button
                type="button"
                disabled={disabled || busy}
                onClick={async () => {
                  setBusy(true)
                  try {
                    if (await restore(item)) {
                      setRestoring(null)
                      setMessage(t('workflow.restored'))
                      refresh()
                    } else setMessage(t('workflow.restoreFailed'))
                  } catch {
                    setMessage(t('workflow.restoreFailed'))
                  } finally {
                    setBusy(false)
                  }
                }}
              >
                {t('workflow.confirmRestoreAction')}
              </button>
              <button type="button" disabled={busy} onClick={() => setRestoring(null)}>
                {t('workflow.keep')}
              </button>
            </div>
          )}
          {deleting === item.key && (
            <div>
              <p>{t('workflow.confirmDelete')}</p>
              <button
                type="button"
                disabled={disabled || busy}
                onClick={() => {
                  try {
                    localStorage.removeItem(item.key)
                    setDeleting(null)
                    refresh()
                  } catch {
                    setError(true)
                  }
                }}
              >
                {t('workflow.deleteConfirmed')}
              </button>
              <button type="button" onClick={() => setDeleting(null)}>
                {t('workflow.keep')}
              </button>
            </div>
          )}
        </article>
      ))}
    </details>
  )
}
