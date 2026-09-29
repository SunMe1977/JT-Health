import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { documentStatusLabel, formatDateTime } from '../format'
import { aiProvenanceSuffix } from '../components/AiProvenance'
import { t, useT } from '../i18n'
import { EmptyState, ErrorPanel, Skeleton, Avatar, Icon, PageHeader } from '../ui'
import { VoiceInput } from '../components/VoiceInput'
import type { OpenDocument } from '../types'

function statusBadge(status: string): string {
  switch (status) {
    case 'DRAFT':
      return 'badge pending'
    case 'APPROVED':
      return 'badge approved'
    case 'REJECTED':
      return 'badge rejected'
    default:
      return 'badge pending'
  }
}

export default function Documents() {
  useT()
  const [rows, setRows] = useState<OpenDocument[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('ALL')

  const load = () => {
    setLoading(true)
    api
      .dashboardOpenDocuments()
      .then((r) => {
        setRows(r)
        setError(null)
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return rows.filter((d) => {
      if (status !== 'ALL' && d.status !== status) return false
      if (needle && !d.patientName.toLowerCase().includes(needle)) {
        return false
      }
      return true
    })
  }, [rows, query, status])

  return (
    <>
      <PageHeader
        icon="doc"
        title={t('nav.documents')}
        context={
          <>
            <span className="dot" aria-hidden="true" />
            {t('docs.context')}
          </>
        }
      />
      {error && <ErrorPanel message={error} onRetry={load} />}
      {loading && <Skeleton lines={4} label={t('docs.loading')} />}
      {!loading && rows.length === 0 && (
        <EmptyState
          title={t('docs.emptyTitle')}
          hint={t('docs.emptyHint')}
          actionLabel={t('appts.toPatients')}
          actionTo="/patients"
          icon="doc"
        />
      )}
      {!loading && rows.length > 0 && (
        <>
          <div className="filters">
            <div>
              <label htmlFor="doc-search">{t('docs.search')}</label>
              <VoiceInput
                id="doc-search"
                placeholder={t('docs.searchPh')}
                value={query}
                onChange={setQuery}
                aria-label={t('docs.search')}
              />
            </div>
            <div>
              <label htmlFor="doc-status">{t('docs.status')}</label>
              <select id="doc-status" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="ALL">{t('docs.allOpen')}</option>
                <option value="DRAFT">{t('docstatus.DRAFT')}</option>
              </select>
            </div>
          </div>
          {visible.length === 0 && <div className="card muted">{t('docs.noHit')}</div>}
          <div className="grid">
            {visible.map((d) => (
              <div className="card document-card" key={d.id}>
                <div className="patient-row">
                  <span className="avatar-row">
                    <Avatar name={d.patientName} size={32} />
                    <b>{d.patientName}</b>
                  </span>
                  <span className={statusBadge(d.status)}>{documentStatusLabel(d.status)}</span>
                </div>
                <div className="muted" style={{ fontSize: 12, margin: '6px 0 10px' }}>
                  {formatDateTime(d.createdAt)} ·{' '}
                  {aiProvenanceSuffix({ aiProvider: d.aiProvider, aiModel: d.aiModel, promptVersion: null })}
                </div>
                <div className="row">
                  <Link
                    className="link-btn"
                    to={`/patients/${d.patientId}`}
                    aria-label={t('docs.reviewLabel', { name: d.patientName })}
                  >
                    <Icon name="doc" size={14} />
                    {t('docs.review')}
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  )
}
