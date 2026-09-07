import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { defineAbilitiesFor } from '../abilities'
import { api } from '../api'
import { useAuth } from '../auth'
import { auditActionClass, auditActionLabel, formatDateTime } from '../format'
import type { AuditEntry, DashboardSummary } from '../types'

export default function Dashboard() {
  const { user } = useAuth()
  const ability = defineAbilitiesFor(user)
  const canReadAudit = ability.can('read', 'Audit')
  const [summary, setSummary] = useState<DashboardSummary | null>(null)
  const [audit, setAudit] = useState<AuditEntry[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.dashboard().then(setSummary).catch((e: Error) => setError(e.message))
    if (canReadAudit) {
      api.audit().then((rows) => setAudit(rows.slice(0, 8))).catch(() => undefined)
    }
  }, [canReadAudit])

  return (
    <>
      <h2>Dashboard</h2>
      {error && <div className="error">{error}</div>}
      {summary && (
        <div className="grid stats">
          <div className="card stat">
            <h3>Patienten</h3>
            <div className="value">{summary.patients}</div>
          </div>
          <div className="card stat">
            <h3>Offene Dokumentationen</h3>
            <div className="value">{summary.openDocuments}</div>
          </div>
          <div className="card stat">
            <h3>Ausstehende Freigaben</h3>
            <div className="value">{summary.pendingApprovals}</div>
          </div>
          <div className="card stat">
            <h3>AI-Aktivitäten</h3>
            <div className="value">{summary.aiActivities}</div>
          </div>
        </div>
      )}

      <h3 className="section-title">Schnellzugriff</h3>
      <div className="grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
        <div className="card">
          <b>Patienten verwalten</b>
          <p className="muted">Stammdaten, Termine und Notizen der Patienten.</p>
          <Link to="/patients">
            <button className="secondary">Zu den Patienten</button>
          </Link>
        </div>
        {canReadAudit && (
          <div className="card">
            <b>Audit Log</b>
            <p className="muted">Wer hat wann welchen AI-Workflow ausgeführt?</p>
            <Link to="/audit">
              <button className="secondary">Audit öffnen</button>
            </Link>
          </div>
        )}
      </div>

      {canReadAudit && audit.length > 0 && (
        <>
          <h3 className="section-title">Letzte AI-Aktivitäten</h3>
          <table>
            <thead>
              <tr>
                <th>Zeitpunkt</th>
                <th>Wer</th>
                <th>Aktion</th>
                <th>Modell</th>
                <th>Prompt</th>
                <th>Patient</th>
              </tr>
            </thead>
            <tbody>
              {audit.map((entry) => (
                <tr key={entry.id}>
                  <td>{formatDateTime(entry.createdAt)}</td>
                  <td>{entry.actor}</td>
                  <td>
                    <span className={`badge ${auditActionClass(entry.action)}`}>{auditActionLabel(entry.action)}</span>
                  </td>
                  <td>{entry.model ?? '–'}</td>
                  <td>{entry.promptVersion ?? '–'}</td>
                  <td>{entry.patientName ?? '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </>
  )
}
