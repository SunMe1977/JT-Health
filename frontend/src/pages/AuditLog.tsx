import { useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import { auditActionClass, auditActionLabel, formatDateTime } from '../format'
import { EmptyState, ErrorPanel, Skeleton, Icon } from '../ui'
import type { AuditEntry } from '../types'

function toCsv(rows: AuditEntry[]): string {
  const esc = (v: string | number | null | undefined) =>
    `"${String(v ?? '').replace(/"/g, '""')}"`
  const head = 'Zeitpunkt;Akteur;Aktion;Patient-ID;Modell;Prompt;Detail'
  const lines = rows.map((r) =>
    [
      formatDateTime(r.createdAt),
      r.actor,
      auditActionLabel(r.action),
      r.patientId ?? '',
      r.model ?? '',
      r.promptVersion ?? '',
      (r.detail ?? '').replace(/[\r\n]+/g, ' '),
    ]
      .map(esc)
      .join(';'),
  )
  return [head, ...lines].join('\r\n')
}

export default function AuditLog() {
  const [rows, setRows] = useState<AuditEntry[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [query, setQuery] = useState('')
  const [action, setAction] = useState('ALL')

  const load = () => {
    setLoading(true)
    api
      .audit()
      .then((r) => {
        setRows(r)
        setError(null)
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  const actions = useMemo(() => Array.from(new Set(rows.map((r) => r.action))).sort(), [rows])

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return rows.filter((r) => {
      if (action !== 'ALL' && r.action !== action) return false
      if (
        needle &&
        !`${r.actor} ${r.patientId ?? ''} ${auditActionLabel(r.action)} ${r.detail ?? ''} ${r.model ?? ''}`
          .toLowerCase()
          .includes(needle)
      ) {
        return false
      }
      return true
    })
  }, [rows, query, action])

  const exportCsv = () => {
    const blob = new Blob(['\uFEFF' + toCsv(visible)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'audit-log.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <>
      <div className="page-head">
        <h2>
          <Icon name="audit" />
          Audit Log
        </h2>
        {!loading && rows.length > 0 && (
          <button className="secondary" onClick={exportCsv}>
            <Icon name="download" size={15} />
            CSV exportieren
          </button>
        )}
      </div>
      <p className="muted">
        Audit Trail – nachvollziehbar, wer was wann mit der KI gemacht hat. Nur Daten der eigenen
        Organisation.
      </p>
      {error && <ErrorPanel message={error} onRetry={load} />}
      {loading && <Skeleton lines={6} label="Audit-Einträge werden geladen" />}
      {!loading && rows.length === 0 && (
        <EmptyState title="Keine Einträge vorhanden" hint="Aktionen mit KI-Bezug erscheinen hier automatisch." icon="audit" />
      )}
      {!loading && rows.length > 0 && (
        <>
          <div className="filters">
            <div>
              <label htmlFor="audit-search">Suche</label>
              <input
                id="audit-search"
                placeholder="Audit durchsuchen …"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            <div>
              <label htmlFor="audit-action">Aktion</label>
              <select id="audit-action" value={action} onChange={(e) => setAction(e.target.value)}>
                <option value="ALL">Alle Aktionen</option>
                {actions.map((a) => (
                  <option key={a} value={a}>
                    {auditActionLabel(a)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {visible.length === 0 && (
            <div className="card muted">Keine Treffer für diese Filter.</div>
          )}
          {visible.length > 0 && (
            <div className="card">
              <ul className="timeline">
                {visible.map((row) => (
                  <li key={row.id}>
                    <span className="timeline-time">{formatDateTime(row.createdAt)}</span>
                    <div className="timeline-body">
                      <span className={`badge ${auditActionClass(row.action)}`}>
                        {auditActionLabel(row.action)}
                      </span>
                      <span>
                        <b>{row.actor}</b>
                        {row.patientId ? ` · Patient #${row.patientId}` : ''}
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
      )}
    </>
  )
}
