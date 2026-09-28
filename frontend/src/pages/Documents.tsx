import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { documentStatusLabel, formatDateTime } from '../format'
import { aiProvenanceSuffix } from '../components/AiProvenance'
import { EmptyState, ErrorPanel, Skeleton, Avatar, Icon, PageHeader } from '../ui'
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
        title="AI Dokumentation"
        context={
          <>
            <span className="dot" aria-hidden="true" />
            Offene KI-Entwürfe – fachliche Prüfung erforderlich. Freigegebene oder abgelehnte Dokumentationen
            finden sich in der Patientenakte (Verlauf).
          </>
        }
      />
      {error && <ErrorPanel message={error} onRetry={load} />}
      {loading && <Skeleton lines={4} label="Entwürfe werden geladen" />}
      {!loading && rows.length === 0 && (
        <EmptyState
          title="Keine offenen Entwürfe"
          hint="Alle Dokumentationen sind freigegeben. Neue Entwürfe entstehen auf der Patientenseite."
          actionLabel="Zu den Patienten"
          actionTo="/patients"
          icon="doc"
        />
      )}
      {!loading && rows.length > 0 && (
        <>
          <div className="filters">
            <div>
              <label htmlFor="doc-search">Suche</label>
              <input
                id="doc-search"
                placeholder="Entwürfe durchsuchen …"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="doc-status">Status</label>
              <select id="doc-status" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="ALL">Alle offenen</option>
                <option value="DRAFT">Entwurf</option>
              </select>
            </div>
          </div>
          {visible.length === 0 && <div className="card muted">Keine Treffer für diese Filter.</div>}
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
                    aria-label={`Entwurf für ${d.patientName} prüfen`}
                  >
                    <Icon name="doc" size={14} />
                    Prüfen →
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
