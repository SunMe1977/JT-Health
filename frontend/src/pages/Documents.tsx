import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { documentStatusLabel, formatDateTime } from '../format'
import type { OpenDocument } from '../types'

export default function Documents() {
  const [rows, setRows] = useState<OpenDocument[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api
      .dashboardOpenDocuments()
      .then(setRows)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  return (
    <>
      <h2>AI Dokumentation</h2>
      <p className="muted">
        <span className="dot" aria-hidden="true" />
        Offene KI-Entwürfe – fachliche Prüfung erforderlich.
      </p>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {loading && <p className="muted">Lade Entwürfe …</p>}
      {!loading && rows.length === 0 && <div className="card muted">Keine offenen Entwürfe.</div>}
      {!loading && rows.length > 0 && (
        <div className="grid">
          {rows.map((d) => (
            <div className="card" key={d.id}>
              <div className="patient-row">
                <b>{d.patientName}</b>
                <span className="badge draft">{documentStatusLabel(d.status)}</span>
              </div>
              <div className="muted" style={{ fontSize: 12, margin: '6px 0 10px' }}>
                {d.aiProvider}/{d.aiModel} · {formatDateTime(d.createdAt)}
              </div>
              <div className="row">
                <Link className="link-btn" to={`/patients/${d.patientId}`}>
                  Prüfen →
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
