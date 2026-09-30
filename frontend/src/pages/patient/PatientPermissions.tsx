import { Icon } from '../../ui'
import { t } from '../../i18n'

export function PatientPermissions({
  canWriteNotes,
  canCreateAppointment,
  canEditContact,
  canGenerate,
  canApproveDocs,
  canApproveCommunication,
  canSendCommunication,
}: {
  canWriteNotes: boolean
  canCreateAppointment: boolean
  canEditContact: boolean
  canGenerate: boolean
  canApproveDocs: boolean
  canApproveCommunication: boolean
  canSendCommunication: boolean
}) {
  return (
    <>
      <h3 className="section-title" style={{ marginTop: 0 }}>
        <Icon name="shield" size={15} />
        {t('p360.perm.title')}
      </h3>
      <div className="card">
        <p className="muted" style={{ marginTop: 0 }}>
          {t('p360.perm.intro')}
        </p>
        <div
          style={{
            display: 'grid',
            gap: 12,
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          }}
        >
          <div>
            <b>{t('p360.perm.can')}</b>
            <ul className="p360-cap-list" style={{ marginTop: 4 }}>
              <li>{t('p360.perm.view')}</li>
              {canWriteNotes && <li>{t('p360.perm.note')}</li>}
              {canCreateAppointment && <li>{t('p360.perm.appt')}</li>}
              {canEditContact && <li>{t('p360.perm.contact')}</li>}
              {canGenerate && <li>{t('p360.perm.generate')}</li>}
              {canApproveDocs && <li>{t('p360.perm.approve')}</li>}
              {canApproveCommunication && <li>{t('p360.perm.commApprove')}</li>}
              {canSendCommunication && <li>{t('p360.perm.commSend')}</li>}
            </ul>
          </div>
          <div>
            <b>{t('p360.perm.cannot')}</b>
            <ul className="p360-cap-list" style={{ marginTop: 4 }}>
              {!canWriteNotes && <li>{t('p360.perm.note')}</li>}
              {!canCreateAppointment && <li>{t('p360.perm.appt')}</li>}
              {!canEditContact && <li>{t('p360.perm.contact')}</li>}
              {!canGenerate && <li>{t('p360.docs.genTitle')}</li>}
              {!canApproveDocs && <li>{t('p360.perm.approve')}</li>}
              {!canApproveCommunication && <li>{t('p360.perm.commApprove')}</li>}
              {!canSendCommunication && <li>{t('p360.perm.commSend')}</li>}
            </ul>
            {canWriteNotes &&
              canCreateAppointment &&
              canEditContact &&
              canGenerate &&
              canApproveDocs &&
              canApproveCommunication &&
              canSendCommunication && <p className="muted">{t('p360.perm.all')}</p>}
          </div>
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>
          {t('p360.perm.enforced')}
        </p>
      </div>
    </>
  )
}
