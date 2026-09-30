import type { ReactNode } from 'react'
import type { DraftSaveStatus } from '../hooks/useDocumentDraft'
import { t } from '../i18n'
import { formatDateTime } from '../format'

/**
 * Eindeutige Anzeige des Speicherzustands: „Ungespeichert“, „Speichert“,
 * „Gespeichert“ — plus Fehler- und Konfliktzustand, damit nie unklar bleibt,
 * ob der Bearbeitungsstand beim Server liegt.
 *
 * Bewusst als `role="status"` mit Text (nicht nur als Farbe/Badge): der Zustand ist
 * sicherheitsrelevant, und Screenreader-Nutzer müssen ihn genauso erkennen.
 */
export function DraftSaveIndicator({
  status,
  savedAt,
  savedBy,
  error,
  editable,
  onRetry,
  onDiscard,
  onResolveConflict,
}: {
  status: DraftSaveStatus
  savedAt: string | null
  savedBy: string | null
  error: unknown
  editable: boolean
  onRetry: () => void
  onDiscard: () => void
  /** Öffnet den Konfliktdialog erneut, wenn er mit „später entscheiden" geschlossen wurde. */
  onResolveConflict?: () => void
}) {
  if (!editable) return null

  const message: ReactNode = (() => {
    switch (status) {
      case 'unsaved':
        return t('draft.save.unsaved')
      case 'saving':
        return t('draft.save.saving')
      case 'saved':
        return savedAt
          ? `${t('draft.save.saved')} · ${t('draft.save.savedAt', { when: formatDateTime(savedAt) })}${
              savedBy ? ` · ${t('draft.save.savedBy', { by: savedBy })}` : ''
            }`
          : t('draft.save.saved')
      case 'error':
        return (
          <>
            {t('draft.save.error')}
            <span className="muted"> — {t('draft.save.errorHint')}</span>
          </>
        )
      case 'conflict':
        return t('draft.save.conflict')
      default:
        return t('draft.save.idle')
    }
  })()

  return (
    <div className={`draft-save draft-save-${status}`}>
      <span className="draft-save-text" role="status" aria-live="polite" aria-atomic="true">
        {status === 'saving' && <span className="draft-save-spinner" aria-hidden="true" />}
        {message}
      </span>
      {status === 'error' && (
        <span className="draft-save-actions">
          <button type="button" className="link-btn" onClick={onRetry}>
            {t('draft.save.retry')}
          </button>
          <button type="button" className="link-btn" onClick={onDiscard}>
            {t('draft.save.discard')}
          </button>
          {error instanceof Error && error.message ? <span className="muted"> {error.message}</span> : null}
        </span>
      )}
      {status === 'conflict' && onResolveConflict && (
        <span className="draft-save-actions">
          <button type="button" className="link-btn" onClick={onResolveConflict}>
            {t('draft.conflict.resolve')}
          </button>
        </span>
      )}
    </div>
  )
}
