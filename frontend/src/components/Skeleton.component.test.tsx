// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { Skeleton } from './Skeleton'

afterEach(cleanup)

describe('Skeleton', () => {
  it('Text-Variante rendert eine Zeile in voller Breite', () => {
    const { container } = render(<Skeleton variant="text" />)
    expect(container.querySelectorAll('.skeleton > div')).toHaveLength(1)
  })

  it('Card-Variante rendert Titel, Zeilen und Aktion', () => {
    const { container } = render(<Skeleton variant="card" lines={3} />)
    // Titel + 3 Zeilen + Aktions-Pille.
    expect(container.querySelector('.skeleton-card')?.querySelectorAll('div')).toHaveLength(5)
  })

  it('Patient-Card zeigt Avatar, Texte und Badge', () => {
    const { container } = render(<Skeleton variant="patient-card" />)
    const card = container.querySelector('.skeleton-patient-card')
    expect(card).not.toBeNull()
    expect(card?.querySelectorAll('div').length).toBeGreaterThan(4)
  })

  it('Table-Row rendert sechs Zellen', () => {
    const { container } = render(<Skeleton variant="table-row" />)
    const row = container.querySelector('.skeleton-table-row')
    expect(row?.firstElementChild?.childElementCount).toBe(6)
  })

  it('letzte Zeile bei Mehrzeilern ist kürzer', () => {
    const { container } = render(<Skeleton variant="text" lines={3} />)
    const lines = container.querySelectorAll('.skeleton > div')
    expect(lines).toHaveLength(3)
    expect((lines[2] as HTMLElement).style.width).toBe('60%')
  })
})
