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
      <p className="muted">Nachvollziehbar: Wer hat wann was getan – nur Daten der eigenen Organisation.</p>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {loading && <p className="muted">Lade …</p>}
      {!loading && (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Zeitpunkt</th>
                <th>Wer</th>
                <th>Aktion</th>
                <th>Ressource</th>
                <th>Patient</th>
                <th>KI-Modell</th>
                <th>Prompt-Version</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{formatDateTime(row.createdAt)}</td>
                  <td>
                    {row.actor}
                    {row.actorUserId ? <span className="muted"> (#{row.actorUserId})</span> : null}
                  </td>
                  <td>
                    <span className={`badge ${auditActionClass(row.action)}`}>
                      {auditActionLabel(row.action)}
                    </span>
                  </td>
                  <td>
                    {row.entityType && row.entityId ? `${row.entityType} #${row.entityId}` : '–'}
                  </td>
                  <td>{row.patientName ?? '–'}</td>
                  <td>{row.model ?? '–'}</td>
                  <td>{row.promptVersion ?? '–'}</td>
                  <td>{row.detail}</td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="muted">
                    Keine Einträge vorhanden
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
