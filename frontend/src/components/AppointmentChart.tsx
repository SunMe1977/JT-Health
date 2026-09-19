import { useMemo } from 'react'
import { Chart } from './Charts'
import type { DashboardAppointment } from '../types'

/**
 * Termine pro Tag (heute + 13 Folgetage) aus der echten Terminliste.
 * Keine erfundenen Status-Anteile — nur gezählte Tage.
 */
export function AppointmentChart({ appointments }: { appointments: DashboardAppointment[] }) {
  const data = useMemo(() => {
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    const days = Array.from({ length: 14 }, (_, i) => {
      const d = new Date(start)
      d.setDate(start.getDate() + i)
      const label = d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' })
      return { day: label, termine: 0, name: label, value: 0 }
    })
    for (const a of appointments) {
      const t = new Date(a.occursAt)
      if (Number.isNaN(t.getTime())) continue
      t.setHours(0, 0, 0, 0)
      const diff = Math.round((t.getTime() - start.getTime()) / 86_400_000)
      if (diff >= 0 && diff < 14) {
        days[diff].termine += 1
        days[diff].value += 1
      }
    }
    return days
  }, [appointments])

  if (appointments.length === 0) return null

  return (
    <Chart
      data={data}
      type="bar"
      xKey="day"
      yKeys={['termine']}
      colors={['#0f766e']}
      height={240}
      title="Termine – nächste 14 Tage"
      showLegend={false}
    />
  )
}
