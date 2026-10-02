import { Icon } from '../../ui'
import { t } from '../../i18n'
import { VoiceInput, VoiceTextarea } from '../../components/VoiceInput'
import { formatDateTime } from '../../format'
import type { Communication, PatientDetail } from '../../types'

export function CommunicationTab({
  pendingComms,
  approvedComms,
  canGenerate,
  detail,
  generateComm,
  commBusy,
  activeComm,
  commSubject,
  setCommSubject,
  commBody,
  setCommBody,
  canApproveCommunication,
  approveComm,
  canSendCommunication,
  sendComm,
  comms,
  commStatusLabel,
  openComm,
}: {
  pendingComms: Communication[]
  approvedComms: Communication[]
  canGenerate: boolean
  detail: PatientDetail
  generateComm: () => void
  commBusy: boolean
  activeComm: Communication | null
  commSubject: string
  setCommSubject: (value: string) => void
  commBody: string
  setCommBody: (value: string) => void
  canApproveCommunication: boolean
  approveComm: (communication?: Communication) => void
  canSendCommunication: boolean
  sendComm: (communication?: Communication) => void
  comms: Communication[]
  commStatusLabel: (status: Communication['status']) => string
  openComm: (communication: Communication) => void
}) {
  return (
    <>
      <h3 className="section-title" style={{ marginTop: 0 }}>
        <Icon name="chat" size={15} />
        {t('p360.comm.title')}
      </h3>
      {(pendingComms.length > 0 || approvedComms.length > 0) && (
        <div className="p360-badges" style={{ marginBottom: 10 }}>
          {pendingComms.length > 0 && (
            <span className="badge action">
              {pendingComms.length === 1
                ? t('p360.comm.pendingOne', { n: pendingComms.length })
                : t('p360.comm.pendingMany', { n: pendingComms.length })}
            </span>
          )}
          {approvedComms.length > 0 && (
            <span className="badge pending">
              {t('p360.comm.approvedUnsent', { n: approvedComms.length })}
            </span>
          )}
        </div>
      )}
      <div className="card">
        {canGenerate && detail.documents.some((d) => d.status === 'APPROVED') && (
          <div className="row" style={{ marginBottom: 12 }}>
            <button onClick={generateComm} disabled={commBusy}>
              <Icon name="sparkles" size={15} />
              {t('p360.comm.generate')}
            </button>
          </div>
        )}
        {activeComm && (
          <>
            <label htmlFor="comm-subject">{t('p360.comm.subject')}</label>
            <VoiceInput
              id="comm-subject"
              value={commSubject}
              onChange={setCommSubject}
              aria-label={t('p360.comm.subject')}
            />
            <label htmlFor="comm-body">{t('p360.comm.body')}</label>
            <VoiceTextarea
              id="comm-body"
              value={commBody}
              onChange={setCommBody}
              aria-label={t('p360.comm.body')}
              disabled={activeComm.status !== 'DRAFT'}
            />
            {activeComm.status === 'DRAFT' && canApproveCommunication && (
              <div className="row" style={{ marginTop: 10 }}>
                <button onClick={() => approveComm()} disabled={commBusy}>
                  <Icon name="check" size={15} />
                  {t('p360.docs.approve')}
                </button>
              </div>
            )}
            {activeComm.status === 'APPROVED' && canSendCommunication && (
              <div className="row" style={{ marginTop: 10 }}>
                <button onClick={() => sendComm()} disabled={commBusy}>
                  <Icon name="check" size={15} />
                  {t('p360.comm.send')}
                </button>
              </div>
            )}
          </>
        )}
        {comms.length === 0 && <p className="muted">{t('p360.comm.none')}</p>}
        {comms.map((c) => (
          <div key={c.id} style={{ borderBottom: '1px solid var(--border)', padding: '10px 0' }}>
            <div className="patient-row">
              <b>{c.subject}</b>
              <span className={`badge ${c.status.toLowerCase()}`}>{commStatusLabel(c.status)}</span>
            </div>
            <p style={{ margin: '6px 0 0' }}>{c.body}</p>
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
              {c.deliveryMethod}
              {c.sentAt ? ` · ${formatDateTime(c.sentAt)}` : ''}
            </div>
            {(c.status === 'DRAFT' || c.status === 'APPROVED') && (
              <div className="row" style={{ marginTop: 8 }}>
                {c.status === 'DRAFT' && canApproveCommunication && (
                  <>
                    <button className="secondary" disabled={commBusy} onClick={() => openComm(c)}>
                      <Icon name="edit" size={15} />
                      {t('p360.docs.edit')}
                    </button>
                    <button disabled={commBusy} onClick={() => approveComm(c)}>
                      <Icon name="check" size={15} />
                      {t('p360.docs.approve')}
                    </button>
                  </>
                )}
                {c.status === 'APPROVED' && canSendCommunication && (
                  <button disabled={commBusy} onClick={() => sendComm(c)}>
                    <Icon name="check" size={15} />
                    {t('p360.comm.send')}
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  )
}
