import type { DraftConflictState } from '../hooks/useDocumentDraft'
import { t } from '../i18n'
import { formatDateTime, normalizeLineBreaks } from '../format'

/**
 * Konfliktauflösung bei paralleler Bearbeitung.
 *
 * Zeigt beide Fassungen nebeneinander (Fassung im System / meine Fassung) und lässt
 * die Entscheidung bewusst treffen. „Meine Fassung behalten“ ist ein explizites,
 * bewusstes Überschreiben — vorher war beides sichtbar, nichts ging still verloren.
 *
 * Eigene Darstellung statt `DocCompare`: dessen Beschriftungen („Entwurf“/„Eingabe“)
 * passen nicht zu einem Versionskonflikt.
 */
export function DraftConflictDialog({
  conflict,
  onTakeServer,
  onKeepLocal,
  onCancel,
}: {
  conflict: DraftConflictState
  onTakeServer: () => void
  onKeepLocal: () => void
  onCancel: () => void
}) {
  return (
    <div className="card draft-conflict" role="alertdialog" aria-labelledby="draft-conflict-title">
      <h3 id="draft-conflict-title" className="section-title">
        {t('draft.conflict.title')}
      </h3>
      <p>{t('draft.conflict.body', { who: conflict.serverUpdatedBy ?? t('draft.save.unsaved') })}</p>
      <p className="muted" style={{ fontSize: 12 }}>
        {t('draft.conflict.serverInfo', {
          when: formatDateTime(conflict.serverUpdatedAt),
          by: conflict.serverUpdatedBy ?? '–',
        })}
      </p>
      <div className="draft-conflict-grid">
        <section aria-label={t('draft.save.serverVersion')}>
          <h4>{t('draft.save.serverVersion')}</h4>
          <pre className="draft-conflict-pane">{normalizeLineBreaks(conflict.serverContent)}</pre>
        </section>
        <section aria-label={t('draft.save.myVersion')}>
          <h4>{t('draft.save.myVersion')}</h4>
          <pre className="draft-conflict-pane">{normalizeLineBreaks(conflict.localContent)}</pre>
        </section>
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button type="button" onClick={onKeepLocal}>
          {t('draft.conflict.keepMine')}
        </button>
        <button type="button" className="secondary" onClick={onTakeServer}>
          {t('draft.conflict.takeServer')}
        </button>
        <button type="button" className="secondary" onClick={onCancel}>
          {t('draft.conflict.later')}
        </button>
      </div>
    </div>
  )
}
