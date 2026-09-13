import { useEffect, useState } from 'react'
import { api } from '../api'
import { auditActionClass, auditActionLabel, formatDateTime } from '../format'
import type { AuditEntry } from '../types'

export default function AuditLog() {
  const [rows, setRows] = useState<AuditEntry[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.audit().then(setRows).catch((e: Error) => setError(e.message)).finally(() => setLoading(false))
  }, [])

  return (
    <>
      <h2>Audit Log</h2>
      <p className="muted">
        Audit Trail – nachvollziehbar, wer was wann mit der KI gemacht hat. Nur Daten der eigenen
        Organisation.
      </p>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {loading && <p className="muted">Lade …</p>}
      {!loading && rows.length === 0 && <div className="card muted">Keine Einträge vorhanden</div>}
      {!loading && rows.length > 0 && (
        <div className="card">
          <ul className="timeline">
            {rows.map((row) => (
              <li key={row.id}>
                <span className="timeline-time">{formatDateTime(row.createdAt)}</span>
                <div className="timeline-body">
                  <span className={`badge ${auditActionClass(row.action)}`}>
                    {auditActionLabel(row.action)}
                  </span>
                  <span>
                    <b>{row.actor}</b>
                    {row.patientName ? ` · ${row.patientName}` : ''}
                    {row.entityType && row.entityId ? ` · ${row.entityType} #${row.entityId}` : ''}
                  </span>
                  <span className="timeline-meta">
                    {[row.model, row.promptVersion, row.detail].filter(Boolean).join(' · ')}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )
}
