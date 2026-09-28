import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { formatDateTime } from '../format'
import { EmptyState, ErrorPanel, Skeleton, Avatar, PageHeader } from '../ui'
import { LOCALES, getLang, t, useT } from '../i18n'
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
  useT()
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

  const weekLabel = `${weekDays[0].toLocaleDateString(LOCALES[getLang()], { day: '2-digit', month: '2-digit' })} – ${weekDays[6].toLocaleDateString(LOCALES[getLang()], { day: '2-digit', month: '2-digit', year: 'numeric' })}`

  return (
    <>
      <PageHeader
        icon="calendar"
        title={t('nav.appointments')}
        actions={
          <div className="view-toggle" role="tablist" aria-label="Ansicht">
            <button
              role="tab"
              aria-selected={view === 'list'}
              className={view === 'list' ? 'active' : ''}
              onClick={() => setView('list')}
            >
              {t('appts.list')}
            </button>
            <button
              role="tab"
              aria-selected={view === 'week'}
              className={view === 'week' ? 'active' : ''}
              onClick={() => setView('week')}
            >
              {t('appts.week')}
            </button>
          </div>
        }
        context={t('appts.context')}
      />
      {error && <ErrorPanel message={error} onRetry={load} />}
      {loading && <Skeleton lines={5} label={t('appts.loading')} />}
      {!loading && rows.length === 0 && (
        <EmptyState
          title={t('appts.emptyTitle')}
          hint={t('appts.emptyHint')}
          actionLabel={t('appts.toPatients')}
          actionTo="/patients"
          icon="calendar"
        />
      )}
      {!loading && rows.length > 0 && view === 'list' && (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{t('appts.col.time')}</th>
                <th>{t('appts.col.patient')}</th>
                <th>{t('appts.col.reason')}</th>
                <th>{t('appts.col.status')}</th>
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
                        {past ? t('appts.done') : t('appts.open')}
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
              {t('appts.prevWeek')}
            </button>
            <strong>{weekLabel}</strong>
            <button className="secondary" onClick={() => setWeekStart(addDays(weekStart, 7))}>
              {t('appts.nextWeek')}
            </button>
            <button className="secondary" onClick={() => setWeekStart(startOfWeek(new Date()))}>
              {t('appts.thisWeek')}
            </button>
          </div>
          <div className="cal-grid">
            {weekDays.map((day) => {
              const events = byDay.get(dayKey(day)) ?? []
              const isToday = dayKey(day) === dayKey(new Date())
              return (
                <div key={day.toISOString()} className={`cal-day${isToday ? ' today' : ''}`}>
                  <b>
                    {day.toLocaleDateString(LOCALES[getLang()], {
                      weekday: 'short',
                      day: '2-digit',
                      month: '2-digit',
                    })}
                  </b>
                  {events.length === 0 && <span className="muted">–</span>}
                  {events.map((a) => (
                    <Link key={a.id} className="cal-event" to={`/patients/${a.patientId}`}>
                      {new Date(a.occursAt).toLocaleTimeString(LOCALES[getLang()], {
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
