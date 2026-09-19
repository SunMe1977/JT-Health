// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { AppSplash, RouteLoader } from './PageLoader'

afterEach(cleanup)

describe('AppSplash', () => {
  it('zeigt Marke, Nachricht und Ladebalken', () => {
    const { container } = render(<AppSplash message="Sitzung wird geladen …" />)
    const status = screen.getByRole('status', { name: 'Sitzung wird geladen …' })
    expect(status.getAttribute('aria-live')).toBe('polite')
    expect(screen.getByText('JT Health').tagName).toBe('B')
    expect(container.querySelector('.loader-message')?.textContent).toContain('Sitzung wird geladen …')
  })

  it('nutzt Default-Nachricht ohne Props', () => {
    render(<AppSplash />)
    expect(screen.getByRole('status').getAttribute('aria-label')).toBe('Sitzung wird geladen …')
  })
})

describe('RouteLoader', () => {
  it('zeigt Status, Skelett-Karten und Fortschritt', () => {
    const { container } = render(<RouteLoader />)
    const status = screen.getByRole('status', { name: 'Bereich wird geladen …' })
    expect(status.getAttribute('aria-busy')).toBe('true')
    expect(container.querySelector('.route-loader-pill')?.textContent).toContain('Bereich wird geladen …')
    expect(container.querySelectorAll('.route-loader-card')).toHaveLength(3)
  })

  it('zeigt eigene Nachricht an', () => {
    render(<RouteLoader message="Patienten werden geladen …" />)
    expect(screen.getByRole('status', { name: 'Patienten werden geladen …' })).not.toBeNull()
  })
})
