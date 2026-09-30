// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { DraftSaveIndicator } from './DraftSaveIndicator'
import { DraftConflictDialog } from './DraftConflictDialog'
import type { DraftConflictState } from '../hooks/useDocumentDraft'

afterEach(cleanup)

function renderIndicator(props: Partial<Parameters<typeof DraftSaveIndicator>[0]> = {}) {
  const defaults = {
    status: 'idle' as const,
    savedAt: null,
    savedBy: null,
    error: null,
    editable: true,
    onRetry: vi.fn(),
    onDiscard: vi.fn(),
  }
  render(<DraftSaveIndicator {...defaults} {...props} />)
  return screen.getByRole('status')
}

describe('DraftSaveIndicator', () => {
  it('zeigt die drei Kernzustände eindeutig und unterschiedlich', () => {
    expect(renderIndicator({ status: 'unsaved' }).textContent).toBe('Nicht gespeichert')
    cleanup()
    expect(renderIndicator({ status: 'saving' }).textContent).toContain('Wird gespeichert')
    cleanup()
    expect(renderIndicator({ status: 'saved' }).textContent).toContain('Gespeichert')
  })

  it('nennt Zeitpunkt und Bearbeiter, wenn gespeichert wurde', () => {
    const status = renderIndicator({
      status: 'saved',
      savedAt: '2026-09-30T10:00:00',
      savedBy: 'therapeut',
    })
    expect(status.textContent).toContain('Gespeichert')
    expect(status.textContent).toContain('von therapeut')
  })

  it('markiert Fehler als ungesichert und bietet Wiederholen + Verwerfen', () => {
    const onRetry = vi.fn()
    const onDiscard = vi.fn()
    const status = renderIndicator({
      status: 'error',
      error: new Error('Netzwerkfehler'),
      onRetry,
      onDiscard,
    })
    expect(status.textContent).toContain('Speichern fehlgeschlagen')

    fireEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Änderungen verwerfen' }))
    expect(onRetry).toHaveBeenCalled()
    expect(onDiscard).toHaveBeenCalled()
  })

  it('zeigt Konflikt ausdrücklich an', () => {
    expect(renderIndicator({ status: 'conflict' }).textContent).toBe('Konflikt')
  })

  it('bleibt verborgen, wenn nicht bearbeitet werden darf', () => {
    const { container } = render(
      <DraftSaveIndicator
        status="unsaved"
        savedAt={null}
        savedBy={null}
        error={null}
        editable={false}
        onRetry={vi.fn()}
        onDiscard={vi.fn()}
      />,
    )
    expect(container.textContent).toBe('')
  })
})

describe('DraftConflictDialog', () => {
  const conflict: DraftConflictState = {
    serverContent: 'Fassung B aus dem System',
    localContent: 'Meine Fassung',
    serverVersion: 4,
    serverUpdatedBy: 'drAnders',
    serverUpdatedAt: '2026-09-30T10:05:00',
  }

  it('zeigt beide Fassungen mit Namen und nennt die andere Person', () => {
    render(
      <DraftConflictDialog
        conflict={conflict}
        onTakeServer={vi.fn()}
        onKeepLocal={vi.fn()}
        onCancel={vi.fn()}
      />,
    )
    const text = document.body.textContent ?? ''
    expect(text).toContain('Entwurf an zwei Stellen geändert')
    expect(text).toContain('drAnders')
    expect(text).toContain('Fassung B aus dem System')
    expect(text).toContain('Meine Fassung')
  })

  it('erlaubt beide Entscheidungen ausdrücklich', () => {
    const onTakeServer = vi.fn()
    const onKeepLocal = vi.fn()
    render(
      <DraftConflictDialog
        conflict={conflict}
        onTakeServer={onTakeServer}
        onKeepLocal={onKeepLocal}
        onCancel={vi.fn()}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Fassung aus dem System übernehmen' }))
    expect(onTakeServer).toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Meine Fassung behalten' }))
    expect(onKeepLocal).toHaveBeenCalled()
  })
  it('Konflikt: Status sichtbar und Dialog über die Statusanzeige erneut öffenbar', () => {
    const onResolveConflict = vi.fn()
    render(
      <DraftSaveIndicator
        status="conflict"
        savedAt={null}
        savedBy={null}
        error={null}
        editable
        onRetry={vi.fn()}
        onDiscard={vi.fn()}
        onResolveConflict={onResolveConflict}
      />,
    )
    expect(screen.getByRole('status').textContent).toContain('Konflikt')
    // Kein "Erneut versuchen" im Konfliktzustand: nur die bewusste Aufloesung.
    expect(screen.queryByRole('button', { name: 'Erneut versuchen' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Konflikt auflösen' }))
    expect(onResolveConflict).toHaveBeenCalled()
  })
})
