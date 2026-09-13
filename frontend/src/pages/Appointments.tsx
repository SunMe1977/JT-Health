import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { formatDateTime } from '../format'
import { EmptyState, ErrorPanel, Skeleton, Avatar, Icon } from '../ui'
import type { DashboardAppointment } from '../types'

function startOfWeek(date: Date): Date {
  const d = new Date(date)
  const day = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - day)
  d.setHours(0, 0, 0, 0)
  return d
}

function addDays(date: Date, n: number): Date {
  const d = new Date(date)
  d.setDate(d.getDate() + n)
  return d
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

export default function Appointments() {
  const [rows, setRows] = useState<DashboardAppointment[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [view, setView] = useState<'list' | 'week'>('list')
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()))

  const load = () => {
    setLoading(true)
    api
      .dashboardAppointments(30)
      .then((r) => {
        setRows(r)
        setError(null)
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  const weekDays = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)), [weekStart])
  const byDay = useMemo(() => {
    const map = new Map<string, DashboardAppointment[]>()
    for (const a of rows) {
      const key = dayKey(new Date(a.occursAt))
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(a)
    }
    return map
  }, [rows])

  const weekLabel = `${weekDays[0].toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })} – ${weekDays[6].toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })}`

  return (
    <>
      <div className="page-head">
        <h2>
          <Icon name="calendar" />
          Termine
        </h2>
        <div className="view-toggle" role="tablist" aria-label="Ansicht">
          <button
            role="tab"
            aria-selected={view === 'list'}
            className={view === 'list' ? 'active' : ''}
            onClick={() => setView('list')}
          >
            Liste
          </button>
          <button
            role="tab"
            aria-selected={view === 'week'}
            className={view === 'week' ? 'active' : ''}
            onClick={() => setView('week')}
          >
            Woche
          </button>
        </div>
      </div>
      <p className="muted">Anstehende Termine der nächsten 30 Tage – eigene Organisation.</p>
      {error && <ErrorPanel message={error} onRetry={load} />}
      {loading && <Skeleton lines={5} label="Termine werden geladen" />}
      {!loading && rows.length === 0 && (
        <EmptyState
          title="Keine anstehenden Termine"
          hint="Sobald Termine angelegt werden, erscheinen sie hier und im Dashboard."
          actionLabel="Zu den Patienten"
          actionTo="/patients"
          icon="calendar"
        />
      )}
      {!loading && rows.length > 0 && view === 'list' && (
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
                      <Link to={`/patients/${a.patientId}`}>
                        <span className="avatar-row">
                          <Avatar name={a.patientName} size={28} />
                          {a.patientName}
                        </span>
                      </Link>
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
      {!loading && rows.length > 0 && view === 'week' && (
        <>
          <div className="row" style={{ marginBottom: 12 }}>
            <button className="secondary" onClick={() => setWeekStart(addDays(weekStart, -7))}>
              ← Vorwoche
            </button>
            <strong>{weekLabel}</strong>
            <button className="secondary" onClick={() => setWeekStart(addDays(weekStart, 7))}>
              Nächste Woche →
            </button>
            <button className="secondary" onClick={() => setWeekStart(startOfWeek(new Date()))}>
              Diese Woche
            </button>
          </div>
          <div className="cal-grid">
            {weekDays.map((day) => {
              const events = byDay.get(dayKey(day)) ?? []
              const isToday = dayKey(day) === dayKey(new Date())
              return (
                <div key={day.toISOString()} className={`cal-day${isToday ? ' today' : ''}`}>
                  <b>
                    {day.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })}
                  </b>
                  {events.length === 0 && <span className="muted">–</span>}
                  {events.map((a) => (
                    <Link key={a.id} className="cal-event" to={`/patients/${a.patientId}`}>
                      {new Date(a.occursAt).toLocaleTimeString('de-DE', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      · {a.patientName}
                    </Link>
                  ))}
                </div>
              )
            })}
          </div>
        </>
      )}
    </>
  )
}
