import { useEffect, useState } from 'react'
import { api } from '../api'
import { formatDateTime } from '../format'
import type { AuditEntry } from '../types'

const ACTION_LABEL: Record<string, string> = {
  GENERATE: 'Entwurf erstellt',
  APPROVE: 'Freigegeben',
  REJECT: 'Abgelehnt',
  LOGIN: 'Login',
}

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
      <p className="muted">Nachvollziehbar: Wer hat wann welchen AI-Workflow ausgeführt?</p>
      {error && <div className="error">{error}</div>}
      {loading && <p className="muted">Lade …</p>}
      {!loading && (
        <table>
          <thead>
            <tr>
              <th>Zeitpunkt</th>
              <th>Wer</th>
              <th>Aktion</th>
              <th>Modell</th>
              <th>Prompt-Version</th>
              <th>Patient</th>
              <th>Detail</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{formatDateTime(row.createdAt)}</td>
                <td>{row.actor}</td>
                <td>
                  <span className={`badge action`}>{ACTION_LABEL[row.action] ?? row.action}</span>
                </td>
                <td>{row.model ?? '–'}</td>
                <td>{row.promptVersion ?? '–'}</td>
                <td>{row.patientName ?? '–'}</td>
                <td>{row.detail}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="muted">
                  Keine Einträge vorhanden
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </>
  )
}
