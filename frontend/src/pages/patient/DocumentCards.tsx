import { canManageDocument, defineAbilitiesFor } from '../../abilities'
import { DocCompare, MarkerChecklist, Icon } from '../../ui'
import { documentStatusLabel, formatDateTime } from '../../format'
import { aiProvenanceSuffix } from '../../components/AiProvenance'
import { t } from '../../i18n'
import type { Document } from '../../types'
export function DocBadges({ doc }: { doc: Document }) {
  const edited = doc.content != null && doc.content !== doc.aiDraft
  return (
    <span className="p360-badges">
      {doc.status === 'DRAFT' && (
        <>
          <span className="badge draft">{t('docbadge.draft')}</span>
          <span className="badge pending">{t('docbadge.review')}</span>
        </>
      )}
      {doc.status === 'APPROVED' && <span className="badge approved">{t('docbadge.approved')}</span>}
      {doc.status === 'REJECTED' && <span className="badge rejected">{t('docbadge.rejected')}</span>}
      {edited && (
        <span className="badge action" title={t('docbadge.editedHint')}>
          {t('docbadge.edited')}
        </span>
      )}
    </span>
  )
}

export function DocCard({
  doc,
  ability,
  docBusy,
  onApprove,
  onEdit,
  onReject,
  onPrint,
}: {
  doc: Document
  ability: ReturnType<typeof defineAbilitiesFor>
  docBusy: boolean
  onApprove: () => void
  onEdit: () => void
  onReject: () => void
  onPrint: () => void
}) {
  return (
    <div className={`card${doc.status === 'DRAFT' ? ' approval-panel' : ''}`}>
      <div className="patient-row">
        <b>{t('p360.docs.title', { id: doc.id })}</b>
        <span className="p360-badges">
          <span className={`badge ${doc.status.toLowerCase()}`}>{documentStatusLabel(doc.status)}</span>
          <DocBadges doc={doc} />
        </span>
      </div>
      <div className="muted" style={{ fontSize: 12, margin: '6px 0 10px' }}>
        {formatDateTime(doc.createdAt)} · {t('p360.docs.from', { by: doc.createdBy ?? '–' })}
        {doc.approvedBy ? ` · ${t('p360.docs.approvedBy', { by: doc.approvedBy })}` : ''} ·{' '}
        {aiProvenanceSuffix(doc)}
      </div>
      <DocCompare draft={doc.content ?? doc.aiDraft} source={doc.sourceNotes} />
      <MarkerChecklist text={doc.content ?? doc.aiDraft} />
      {doc.status === 'APPROVED' && (
        <div className="row" style={{ marginTop: 10 }}>
          <button className="secondary" onClick={onPrint}>
            <Icon name="print" size={15} />
            {t('p360.docs.print')}
          </button>
        </div>
      )}
      {canManageDocument(ability, doc) && (
        <div className="row" style={{ marginTop: 10 }}>
          <button disabled={docBusy} onClick={onApprove}>
            <Icon name="check" size={15} />
            {t('p360.docs.approve')}
          </button>
          <button className="secondary" disabled={docBusy} onClick={onEdit}>
            <Icon name="edit" size={15} />
            {t('p360.docs.edit')}
          </button>
          <button className="danger" disabled={docBusy} onClick={onReject}>
            <Icon name="x" size={15} />
            {t('p360.docs.reject')}
          </button>
        </div>
      )}
    </div>
  )
}
