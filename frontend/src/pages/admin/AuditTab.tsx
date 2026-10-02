import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatDateTime } from '../../permissions'
import type { AuditEntry } from '../../types'

export function AuditTab({ rows, total }: { rows: AuditEntry[]; total: number | null }) {
  const [q, setQ] = useState('')
  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase()
    if (!query) return rows
    return rows.filter((r) =>
      (r.actor + ' ' + r.action + ' ' + (r.detail ?? '')).toLowerCase().includes(query),
    )
  }, [rows, q])

  return (
    <>
      <div className="acc-toolbar">
        <input
          type="search"
          aria-label="Neueste Audit-Ereignisse suchen"
          placeholder="Neueste Ereignisse suchen — Akteur, Aktion, Detail …"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <span className="acc-muted">
          Neueste {rows.length}
          {total != null ? ` von ${total}` : ''} Organisationsereignisse
        </span>
        <Link className="link-btn" to="/audit">
          Vollständiger Audit Log →
        </Link>
      </div>
      <div className="card">
        {filtered.length === 0 && <p className="acc-muted">Keine Audit-Ereignisse gefunden.</p>}
        <ul className="timeline" style={{ margin: 0 }}>
          {filtered.map((r) => (
            <li key={r.id}>
              <span className="timeline-time">{formatDateTime(r.createdAt)}</span>
              <div className="timeline-body">
                <span className="badge">{r.action}</span>
                <span>
                  <b>{r.actor}</b>
                  {r.patientId ? ` · Patient #${r.patientId}` : ''}
                  {r.entityType && r.entityId ? ` · ${r.entityType} #${r.entityId}` : ''}
                </span>
                <span className="timeline-meta">
                  {[r.model, r.promptVersion, r.detail].filter(Boolean).join(' · ')}
                </span>
              </div>
            </li>
          ))}
        </ul>
        <p className="acc-why">
          Berechtigungsänderungen (USER_PERMISSION_GRANTED / REVOKED), Rollenänderungen und Logins erscheinen
          hier mit Akteur, Zeitstempel und Detail. Der CSV-Export liegt im vollständigen Audit Log.
        </p>
      </div>
    </>
  )
}

/* ============================== AI ============================== */
