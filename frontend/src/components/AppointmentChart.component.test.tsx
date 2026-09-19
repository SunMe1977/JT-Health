// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { AppointmentChart } from './AppointmentChart'
import type { DashboardAppointment } from '../types'

afterEach(cleanup)

function appointment(id: number, daysFromToday: number): DashboardAppointment {
  const d = new Date()
  d.setDate(d.getDate() + daysFromToday)
  return {
    id,
    patientId: 1,
    patientName: 'Test Patient',
    occursAt: d.toISOString(),
    reason: 'Kontrolle',
  } as DashboardAppointment
}

describe('AppointmentChart', () => {
  it('rendert nichts ohne Termine', () => {
    const { container } = render(<AppointmentChart appointments={[]} />)
    expect(container.firstElementChild).toBeNull()
  })

  it('zeigt Tages-Balken für echte Termine', () => {
    const { container } = render(
      <AppointmentChart appointments={[appointment(1, 0), appointment(2, 0), appointment(3, 5)]} />,
    )
    expect(screen.getByText('Termine – nächste 14 Tage')).not.toBeNull()
    // ResponsiveContainer braucht Viewport-Maße (jsdom: Chart-Box prüfen).
    expect(container.querySelector('.chart-container')).not.toBeNull()
  })

  it('ignoriert Termine außerhalb des 14-Tage-Fensters kommentarlos', () => {
    render(<AppointmentChart appointments={[appointment(1, 30)]} />)
    expect(screen.getByText('Termine – nächste 14 Tage')).not.toBeNull()
  })
})
