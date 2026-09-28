import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError } from '../api'
import { auditActionLabel, auditActionClass, formatDateTime } from '../format'
import { EmptyState, ErrorPanel, Skeleton, PageHeader } from '../ui'
import { t, useT } from '../i18n'
import Forbidden from './Forbidden'
import type { TherapistAuditEntry } from '../types'

export default function MyActivity() {
  useT()
  const [rows, setRows] = useState<TherapistAuditEntry[]>([])
  const [error, setError] = useState<unknown>(null)
  const [loading, setLoading] = useState(true)
  const seqRef = useRef(0)

  const load = useCallback(async () => {
    const seq = ++seqRef.current
    setLoading(true)
    try {
      const r = await api.myActivity(50)
      if (seqRef.current !== seq) return
      setRows(r)
      setError(null)
    } catch (e: unknown) {
      if (seqRef.current !== seq) return
      setError(e)
    } finally {
      if (seqRef.current === seq) setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  if (loading) return <Skeleton lines={6} label={t('activity.loading')} />
  // 403 (z. B. nach Rollenwechsel): kein Retry-Loop, sondern klare Absage.
  if (error instanceof ApiError && error.status === 403) {
    return <Forbidden resource={t('activity.forbidden')} />
  }
  if (error) {
    const message = error instanceof Error ? error.message : t('activity.loadError')
    return <ErrorPanel message={message} onRetry={load} />
  }

  return (
    <>
      <PageHeader icon="audit" title={t('activity.title')} context={t('activity.context')} />
      {!loading && rows.length === 0 && (
        <EmptyState title={t('activity.empty')} hint={t('activity.emptyHint')} icon="audit" />
      )}
      {rows.length > 0 && (
        <div className="card">
          <ul className="timeline">
            {rows.map((row, i) => (
              <li key={i}>
                <span className="timeline-time">{formatDateTime(row.createdAt)}</span>
                <div className="timeline-body">
                  <span className={`badge ${auditActionClass(row.action)}`}>
                    {auditActionLabel(row.action)}
                  </span>
                  <span>
                    <b>{row.detail}</b>
                  </span>
                  {row.patientRef ? <span className="muted">· {row.patientRef}</span> : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
