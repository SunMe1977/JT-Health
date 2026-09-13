import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { formatDateTime } from '../format'
import type { DashboardAppointment } from '../types'

export default function Appointments() {
  const [rows, setRows] = useState<DashboardAppointment[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api
      .dashboardAppointments(30)
      .then(setRows)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  return (
    <>
      <h2>Termine</h2>
      <p className="muted">Anstehende Termine der nächsten 30 Tage – eigene Organisation.</p>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {loading && <p className="muted">Lade Termine …</p>}
      {!loading && rows.length === 0 && <div className="card muted">Keine anstehenden Termine.</div>}
      {!loading && rows.length > 0 && (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Zeitpunkt</th>
                <th>Patient</th>
                <th>Grund</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((a) => {
                const past = new Date(a.occursAt).getTime() < Date.now()
                return (
                  <tr key={a.id}>
                    <td>{formatDateTime(a.occursAt)}</td>
                    <td>
                      <Link to={`/patients/${a.patientId}`}>{a.patientName}</Link>
                    </td>
                    <td className="muted">{a.reason ?? '–'}</td>
                    <td>
                      <span className={`badge ${past ? 'approved' : 'pending'}`}>
                        {past ? '✓' : 'Offen'}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}
