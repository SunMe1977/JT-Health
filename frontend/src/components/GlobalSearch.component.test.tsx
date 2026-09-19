// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { GlobalSearch } from './GlobalSearch'

afterEach(cleanup)

const patientsPage = vi.fn()

vi.mock('../api', () => ({
  api: {
    get patientsPage() {
      return patientsPage
    },
  },
}))

function renderSearch() {
  return render(
    <MemoryRouter>
      <GlobalSearch />
    </MemoryRouter>,
  )
}

describe('GlobalSearch', () => {
  it('rendert Schnellsuche ohne Ergebnisse', () => {
    renderSearch()
    expect(screen.getByPlaceholderText('Schnellsuche …')).not.toBeNull()
    expect(screen.queryByRole('listbox')).toBeNull()
  })

  it('sucht erst ab zwei Zeichen serverseitig', async () => {
    renderSearch()
    fireEvent.change(screen.getByPlaceholderText('Schnellsuche …'), { target: { value: 'x' } })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(patientsPage).not.toHaveBeenCalled()

    patientsPage.mockResolvedValueOnce({
      content: [{ id: 3, firstName: 'Lukas', lastName: 'Berger' }],
    })
    fireEvent.change(screen.getByPlaceholderText('Schnellsuche …'), { target: { value: 'luk' } })
    await waitFor(() => expect(screen.getByRole('listbox')).not.toBeNull())
    expect(patientsPage).toHaveBeenCalledWith(0, 6, 'luk')
    expect(screen.getByRole('link', { name: 'Lukas Berger' }).getAttribute('href')).toBe('/patients/3')
  })

  it('zeigt „Keine Treffer" bei leerem Ergebnis', async () => {
    renderSearch()
    patientsPage.mockResolvedValueOnce({ content: [] })
    fireEvent.change(screen.getByPlaceholderText('Schnellsuche …'), { target: { value: 'zzz' } })
    await waitFor(() => expect(screen.getByText('Keine Treffer')).not.toBeNull())
  })
})
