import { useCallback, useEffect, useRef, useState } from 'react'
import { api, ApiError } from '../api'
import { auditActionLabel, auditActionClass, formatDateTime } from '../format'
import { EmptyState, ErrorPanel, Skeleton, Icon } from '../ui'
import Forbidden from './Forbidden'
import type { TherapistAuditEntry } from '../types'

export default function MyActivity() {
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

  if (loading) return <Skeleton lines={6} label="Aktivitäten werden geladen" />
  // 403 (z. B. nach Rollenwechsel): kein Retry-Loop, sondern klare Absage.
  if (error instanceof ApiError && error.status === 403) {
    return <Forbidden resource="die Aktivitäten" />
  }
  if (error) {
    const message = error instanceof Error ? error.message : 'Laden fehlgeschlagen'
    return <ErrorPanel message={message} onRetry={load} />
  }

  return (
    <>
      <div className="page-head">
        <h2>
          <Icon name="audit" />
          Meine Aktivitäten
        </h2>
      </div>
      <p className="muted">
        Deine eigenen Aktionen und Logins – nur deine Ereignisse, keine Organisation-Übersicht.
      </p>
      {!loading && rows.length === 0 && (
        <EmptyState
          title="Keine Aktivitäten"
          hint="Noch keine KI-Entwürfe oder Freigaben vorhanden."
          icon="audit"
        />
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
