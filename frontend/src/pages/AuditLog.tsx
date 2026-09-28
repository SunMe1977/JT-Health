import { useCallback, useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { auditActionClass, auditActionLabel, auditSentence, formatDateTime } from '../format'
import { EmptyState, ErrorPanel, Skeleton, Icon, PageHeader } from '../ui'
import type { AuditEntry } from '../types'

// Feste Aktionsliste (Codes wie in der DB); neue Codes erscheinen per Suche,
// nicht im Dropdown — bewusst kein Distinct-Endpoint (kein Vollscan).
const ACTION_CODES = [
  'LOGIN',
  'LOGIN_FAILED',
  'ACCESS_DENIED',
  'PATIENT_CREATED',
  'PATIENT_PURGED',
  'AI_DOCUMENT_GENERATED',
  'AI_FALLBACK_USED',
  'DOCUMENT_APPROVED',
  'DOCUMENT_REJECTED',
  'COMMUNICATION_GENERATED',
  'COMMUNICATION_SENT',
]

const PAGE_SIZES = [25, 50, 100]
// CSV-Export-Schranke: schuetzt Browser Heap vor Riesen-Exporten.
const CSV_EXPORT_MAX_ROWS = 5000

function toCsv(rows: AuditEntry[]): string {
  const esc = (v: string | number | null | undefined) => `"${String(v ?? '').replace(/"/g, '""')}"`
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
  const [exporting, setExporting] = useState(false)
  const [query, setQuery] = useState('')
  const [action, setAction] = useState('ALL')
  const [page, setPage] = useState(0)
  const [size, setSize] = useState(50)
  const [totalElements, setTotalElements] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const seqRef = useRef(0)

  const load = useCallback((p: number, s: number, q: string, a: string) => {
    // Sequenznummer verwirft ueberholte Antworten (s. Patienten-Seite).
    const seq = ++seqRef.current
    setLoading(true)
    api
      .auditPage(p, s, q, a)
      .then((r) => {
        if (seqRef.current !== seq) return
        setRows(r.content)
        setPage(r.page)
        setTotalElements(r.totalElements)
        setTotalPages(r.totalPages)
        setError(null)
      })
      .catch((e: Error) => {
        if (seqRef.current !== seq) return
        setError(e.message)
      })
      .finally(() => {
        if (seqRef.current === seq) setLoading(false)
      })
  }, [])

  useEffect(() => {
    load(0, size, query, action)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const applyFilters = (q: string, a: string, s: number) => {
    setQuery(q)
    setAction(a)
    setSize(s)
    load(0, s, q, a)
  }

  const resetFilters = () => {
    applyFilters('', 'ALL', size)
  }

  const hasActiveFilter = query.trim() !== '' || action !== 'ALL'

  const exportCsv = async () => {
    setExporting(true)
    try {
      // Exportiert die komplette gefilterte Treffermenge (seitenweise
      // nachgeladen, gedeckelt), nicht nur die aktuelle Seite.
      const all: AuditEntry[] = []
      let p = 0
      for (;;) {
        const r = await api.auditPage(p, size, query, action)
        all.push(...r.content)
        if (all.length >= r.totalElements || all.length >= CSV_EXPORT_MAX_ROWS) break
        if (p + 1 >= r.totalPages) break
        p += 1
      }
      const blob = new Blob(['\uFEFF' + toCsv(all)], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'audit-log.csv'
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setExporting(false)
    }
  }

  const hasRows = !loading && totalElements > 0

  return (
    <>
      <PageHeader
        icon="audit"
        title="Audit Log"
        context={
          <>
            Audit Trail – nachvollziehbar, wer was wann mit der KI gemacht hat. Nur Daten der eigenen
            Organisation. Der CSV-Export enthaelt die komplette gefilterte Treffermenge (begrenzt auf{' '}
            {CSV_EXPORT_MAX_ROWS} Zeilen).
          </>
        }
        actions={
          hasRows ? (
            <button className="secondary" onClick={() => void exportCsv()} disabled={exporting}>
              <Icon name="download" size={15} />
              {exporting ? 'Exportiert …' : 'CSV exportieren'}
            </button>
          ) : undefined
        }
      />
      {error && <ErrorPanel message={error} onRetry={() => load(page, size, query, action)} />}
      {loading && <Skeleton lines={6} label="Audit-Einträge werden geladen" />}
      {!loading && (
        <>
          <div className="filters">
            <div>
              <label htmlFor="audit-search">Suche</label>
              <input
                id="audit-search"
                placeholder="Audit durchsuchen …"
                value={query}
                onChange={(e) => applyFilters(e.target.value, action, size)}
              />
            </div>
            <div>
              <label htmlFor="audit-action">Aktion</label>
              <select
                id="audit-action"
                value={action}
                onChange={(e) => applyFilters(query, e.target.value, size)}
              >
                <option value="ALL">Alle Aktionen</option>
                {ACTION_CODES.map((a) => (
                  <option key={a} value={a}>
                    {auditActionLabel(a)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="audit-size">Pro Seite</label>
              <select
                id="audit-size"
                value={size}
                onChange={(e) => applyFilters(query, action, Number(e.target.value))}
              >
                {PAGE_SIZES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            {hasActiveFilter && (
              <div style={{ alignSelf: 'end' }}>
                <button className="secondary" onClick={resetFilters}>
                  Filter zurücksetzen
                </button>
              </div>
            )}
          </div>
          {totalElements === 0 && !hasActiveFilter && (
            <EmptyState
              title="Keine Einträge vorhanden"
              hint="Aktionen mit KI-Bezug erscheinen hier automatisch."
              icon="audit"
            />
          )}
          {totalElements === 0 && hasActiveFilter && (
            <div className="card muted">Keine Treffer für diese Filter.</div>
          )}
          {totalElements > 0 && (
            <>
              {rows.length === 0 && <div className="card muted">Keine Treffer für diese Filter.</div>}
              {rows.length > 0 && (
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
                            <b>{auditSentence(row)}</b>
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
                  <div className="pager">
                    <button
                      className="secondary"
                      disabled={page <= 0}
                      onClick={() => load(page - 1, size, query, action)}
                    >
                      ← Zurück
                    </button>
                    <span className="muted">
                      Seite {totalPages === 0 ? 0 : page + 1} von {totalPages} · {totalElements} Einträge
                    </span>
                    <button
                      className="secondary"
                      disabled={page + 1 >= totalPages}
                      onClick={() => load(page + 1, size, query, action)}
                    >
                      Weiter →
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      )}
    </>
  )
}
