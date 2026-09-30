// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { DraftManager } from './DraftManager'
beforeEach(() => {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => data.set(k, v),
    removeItem: (k: string) => data.delete(k),
    key: (i: number) => [...data.keys()][i],
    get length() {
      return data.size
    },
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
it('isoliert beschädigte Fassungen, sortiert und sucht und bestätigt die Wiederherstellung mit Speicher-ID', async () => {
  const key = '12345678-1234-1234-1234-123456789012'
  localStorage.setItem(
    'note:branch:old',
    JSON.stringify({ text: 'Alte Fassung', savedAt: '2026-01-01T00:00:00Z' }),
  )
  localStorage.setItem(
    'note:branch:new',
    JSON.stringify({ text: 'Neue Fassung', savedAt: '2026-02-01T00:00:00Z', requestKey: key }),
  )
  localStorage.setItem('note:branch:broken', '{')
  const restore = vi.fn().mockResolvedValue(true)
  render(<DraftManager storageKey="note" restore={restore} />)
  fireEvent.click(screen.getByText('Lokale Entwürfe verwalten'))
  await screen.findByText('Neue Fassung')
  expect(screen.getAllByRole('article')[0].textContent).toContain('Neue Fassung')
  expect(screen.getByText(/1 beschädigte Fassungen/)).toBeTruthy()
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Neue' } })
  expect(screen.queryByText('Alte Fassung')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Diese Fassung übernehmen' }))
  expect(restore).not.toHaveBeenCalled()
  fireEvent.click(screen.getByRole('button', { name: 'Fassung übernehmen bestätigen' }))
  await waitFor(() =>
    expect(restore).toHaveBeenCalledWith(expect.objectContaining({ text: 'Neue Fassung', requestKey: key })),
  )
  await screen.findByText('Fassung übernommen und lokal gesichert.')
  expect(localStorage.getItem('note:branch:broken')).toBe('{')
})
