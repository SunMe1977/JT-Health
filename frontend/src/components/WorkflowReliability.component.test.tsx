// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Modal } from '../ui'
import { BuildVersion } from './BuildVersion'
import { DocumentReview } from './DocumentReview'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('schließt nur den obersten Dialog und stellt Scrollen und Fokus wieder her', () => {
  const lower = vi.fn()
  const upper = vi.fn()
  const trigger = document.createElement('button')
  document.body.append(trigger)
  trigger.focus()
  const first = render(
    <Modal title="Erster" onClose={lower}>
      <input aria-label="Eingabe" />
    </Modal>,
  )
  const second = render(
    <Modal title="Zweiter" onClose={upper}>
      <button>Aktion</button>
    </Modal>,
  )
  fireEvent.keyDown(document, { key: 'Escape' })
  expect(upper).toHaveBeenCalledOnce()
  expect(lower).not.toHaveBeenCalled()
  second.unmount()
  expect(document.body.style.overflow).toBe('hidden')
  first.unmount()
  expect(document.body.style.overflow).toBe('')
  expect(document.activeElement).toBe(trigger)
  trigger.remove()
})

it('gibt eine hängende Versionsprüfung nach acht Sekunden wieder frei', async () => {
  vi.useFakeTimers()
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
        }),
    ),
  )
  render(<BuildVersion />)
  fireEvent.click(screen.getByLabelText(/^App-Version /))
  fireEvent.click(screen.getByRole('button', { name: 'Version prüfen' }))
  await act(async () => {
    await vi.advanceTimersByTimeAsync(8000)
  })
  expect(screen.getByRole('status').textContent).toContain('Zeitlimit')
  expect((screen.getByRole('button', { name: 'Version prüfen' }) as HTMLButtonElement).disabled).toBe(false)
})

it('macht eine lange Ausgangsnotiz per Tastatur scrollbar und einklappbar', () => {
  render(
    <DocumentReview source="Lange Ausgangsnotiz">
      <textarea aria-label="Entwurf" />
    </DocumentReview>,
  )
  const region = screen.getByRole('region', { name: 'Text der Ausgangsnotiz' })
  expect(region.tabIndex).toBe(0)
  const details = region.closest('details')!
  expect(details.open).toBe(true)
  fireEvent.click(screen.getByText('Ausgangsnotiz anzeigen / einklappen'))
  expect(details.open).toBe(false)
  expect(screen.getByRole('textbox', { name: 'Entwurf' })).toBeTruthy()
})
