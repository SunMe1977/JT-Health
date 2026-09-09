import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import type { PatientSummary } from '../types'

export default function Patients() {
  const [patients, setPatients] = useState<PatientSummary[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.patients().then(setPatients).catch((e: Error) => setError(e.message)).finally(() => setLoading(false))
  }, [])

  return (
    <>
      <h2>Patienten</h2>
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {loading && <p className="muted">Lade Patienten …</p>}
      {!loading && (
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Organisation</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {patients.map((p) => (
              <tr key={p.id}>
                <td>
                  {p.firstName} {p.lastName}
                </td>
                <td className="muted">{p.organisation}</td>
                <td style={{ textAlign: 'right' }}>
                  <Link className="link-btn" to={`/patients/${p.id}`}>
                    Öffnen
                  </Link>
                </td>
              </tr>
            ))}
            {patients.length === 0 && (
              <tr>
                <td colSpan={3} className="muted">
                  Keine Patienten vorhanden
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </>
  )
}
