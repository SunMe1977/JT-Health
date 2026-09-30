// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DraftConflictError } from '../api'
import { useDocumentDraft } from './useDocumentDraft'
import type { UseDocumentDraft } from './useDocumentDraft'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

type SaveFn = Parameters<typeof useDocumentDraft>[0]['save']

interface HarnessProps {
  documentId: number | null
  initialContent: string
  initialVersion: number
  save: SaveFn
  enabled?: boolean
  debounceMs?: number
  onReady?: (api: UseDocumentDraft) => void
}

/** Minimale Verdrahtung: nur der Hook, keine UI drumherum. */
function Harness({
  documentId,
  initialContent,
  initialVersion,
  save,
  enabled = documentId != null,
  debounceMs,
  onReady,
}: HarnessProps) {
  const draft = useDocumentDraft({
    documentId,
    initialContent,
    initialVersion,
    enabled,
    save,
    debounceMs,
  })
  onReady?.(draft)
  return (
    <div>
      <textarea
        aria-label="Entwurfstext"
        value={draft.content}
        onChange={(e) => draft.setContent(e.target.value)}
      />
      <span data-testid="status">{draft.status}</span>
      <span data-testid="dirty">{String(draft.dirty)}</span>
      <span data-testid="version">{draft.version}</span>
      <span data-testid="savedBy">{draft.savedBy ?? ''}</span>
      {draft.conflict && <span data-testid="conflict">conflict</span>}
    </div>
  )
}

const ok = (version: number, by = 'therapeut') => ({
  draftContent: 'text',
  draftVersion: version,
  draftUpdatedBy: by,
  draftUpdatedAt: '2026-09-30T10:00:00',
})

async function type(text: string) {
  await act(async () => {
    fireEvent.change(screen.getByLabelText('Entwurfstext'), { target: { value: text } })
  })
}

async function waitStatus(expected: string) {
  await waitFor(() => expect(screen.getByTestId('status').textContent).toBe(expected))
}

describe('useDocumentDraft', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
  })

  it('zeigt Ungespeichert, dann Speichert, dann Gespeichert', async () => {
    const save = vi.fn().mockResolvedValue(ok(1))
    render(<Harness documentId={7} initialContent="Start" initialVersion={0} save={save} />)

    expect(screen.getByTestId('status').textContent).toBe('idle')
    expect(screen.getByTestId('dirty').textContent).toBe('false')

    await type('Start geändert')
    expect(screen.getByTestId('status').textContent).toBe('unsaved')
    expect(screen.getByTestId('dirty').textContent).toBe('true')

    // "Speichert" ist ein eigener Zustand, kein Durchlaufen: mit offenem Versprechen
    // (Netzwerk-Latenz) bleibt er beobachtbar stehen, bis die Antwort da ist.
    let release!: (v: ReturnType<typeof ok>) => void
    save.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve
        }),
    )

    await act(async () => {
      vi.advanceTimersByTime(1500)
    })
    await waitStatus('saving')
    expect(screen.getByTestId('dirty').textContent).toBe('true')

    await act(async () => {
      release(ok(1))
    })
    await waitStatus('saved')

    expect(save).toHaveBeenCalledWith(7, 'Start geändert', 0)
    expect(screen.getByTestId('version').textContent).toBe('1')
    expect(screen.getByTestId('dirty').textContent).toBe('false')
  })

  it('sendet nach jedem Speichern die neue Version (Versionsprüfung über Roundtrips)', async () => {
    const save = vi.fn().mockResolvedValueOnce(ok(1)).mockResolvedValueOnce(ok(2))
    render(<Harness documentId={7} initialContent="A" initialVersion={0} save={save} />)

    await type('A1')
    await act(async () => {
      vi.advanceTimersByTime(1500)
    })
    await waitStatus('saved')

    await type('A2')
    await act(async () => {
      vi.advanceTimersByTime(1500)
    })
    await waitStatus('saved')

    expect(save.mock.calls.map((c) => c[2])).toEqual([0, 1])
  })

  it('warnt beim Verlassen mit ungesicherten Änderungen und nicht nach dem Speichern', async () => {
    const save = vi.fn().mockResolvedValue(ok(1))
    render(<Harness documentId={7} initialContent="Start" initialVersion={0} save={save} />)

    const fireBeforeUnload = () => {
      const event = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent
      window.dispatchEvent(event)
      return event.defaultPrevented
    }

    expect(fireBeforeUnload()).toBe(false)

    await type('ungesichert')
    expect(fireBeforeUnload()).toBe(true)

    await act(async () => {
      vi.advanceTimersByTime(1500)
    })
    await waitStatus('saved')

    expect(fireBeforeUnload()).toBe(false)
  })

  it('Netzausfall: meldet Fehler, verwirft nichts und speichert bei "online" nach', async () => {
    const netzFehler = Object.assign(new Error('Failed to fetch'), { name: 'TypeError' })
    const save = vi.fn().mockRejectedValueOnce(netzFehler).mockResolvedValueOnce(ok(1))
    render(<Harness documentId={7} initialContent="Start" initialVersion={0} save={save} />)

    await type('offener Text')
    await act(async () => {
      vi.advanceTimersByTime(1500)
    })
    await waitStatus('error')

    // Text bleibt im Editor — nichts geht verloren, Status bleibt "ungesichert".
    expect((screen.getByLabelText('Entwurfstext') as HTMLTextAreaElement).value).toBe('offener Text')
    expect(screen.getByTestId('dirty').textContent).toBe('true')

    await act(async () => {
      window.dispatchEvent(new Event('online'))
    })
    await waitStatus('saved')
    expect(save).toHaveBeenCalledTimes(2)
    expect(save.mock.calls[1][1]).toBe('offener Text')
  })

  it('parallele Bearbeitung: 409 führt zum Konflikt, nicht zum Überschreiben', async () => {
    const save = vi
      .fn()
      .mockRejectedValueOnce(
        new DraftConflictError('Konflikt', {
          serverContent: 'Fassung B',
          serverVersion: 4,
          serverUpdatedBy: 'drAnders',
          serverUpdatedAt: '2026-09-30T10:05:00',
        }),
      )
      .mockResolvedValueOnce(ok(5, 'therapeut'))

    render(<Harness documentId={7} initialContent="Start" initialVersion={3} save={save} />)

    await type('meine Fassung')
    await act(async () => {
      vi.advanceTimersByTime(1500)
    })
    await waitStatus('conflict')

    expect(screen.getByTestId('conflict')).toBeTruthy()
    expect(screen.getByTestId('dirty').textContent).toBe('true')
    // Der lokale Text ist unangetastet — die Entscheidung trifft der Nutzer.
    expect((screen.getByLabelText('Entwurfstext') as HTMLTextAreaElement).value).toBe('meine Fassung')
  })

  it('Konfliktauflösung "Server übernehmen" ersetzt lokalen Text und Version', async () => {
    const save = vi.fn().mockRejectedValueOnce(
      new DraftConflictError('Konflikt', {
        serverContent: 'Fassung B',
        serverVersion: 4,
        serverUpdatedBy: 'drAnders',
        serverUpdatedAt: '2026-09-30T10:05:00',
      }),
    )
    let api!: UseDocumentDraft
    render(
      <Harness
        documentId={7}
        initialContent="Start"
        initialVersion={3}
        save={save}
        onReady={(d) => {
          api = d
        }}
      />,
    )

    await type('meine Fassung')
    await act(async () => {
      vi.advanceTimersByTime(1500)
    })
    await waitStatus('conflict')

    await act(async () => {
      api.resolveConflict('server')
    })

    expect((screen.getByLabelText('Entwurfstext') as HTMLTextAreaElement).value).toBe('Fassung B')
    expect(screen.getByTestId('version').textContent).toBe('4')
    expect(screen.getByTestId('savedBy').textContent).toBe('drAnders')
    expect(screen.getByTestId('status').textContent).toBe('saved')
  })

  it('Konfliktauflösung "eigene Fassung behalten" speichert gegen die Serverversion', async () => {
    const save = vi
      .fn()
      .mockRejectedValueOnce(
        new DraftConflictError('Konflikt', {
          serverContent: 'Fassung B',
          serverVersion: 4,
          serverUpdatedBy: 'drAnders',
          serverUpdatedAt: '2026-09-30T10:05:00',
        }),
      )
      .mockResolvedValueOnce(ok(5))
    let api!: UseDocumentDraft
    render(
      <Harness
        documentId={7}
        initialContent="Start"
        initialVersion={3}
        save={save}
        onReady={(d) => {
          api = d
        }}
      />,
    )

    await type('meine Fassung')
    await act(async () => {
      vi.advanceTimersByTime(1500)
    })
    await waitStatus('conflict')

    await act(async () => {
      api.resolveConflict('keep')
    })
    await waitStatus('saved')

    // Entscheidende Aussage: gegen die Serverversion 4 geschrieben, nicht blind über.
    expect(save.mock.calls[1]).toEqual([7, 'meine Fassung', 4])
    expect(screen.getByTestId('version').textContent).toBe('5')
  })

  it('reload: der Serverstand wird als Startwert übernommen und ist ungesichert-frei', async () => {
    const save = vi.fn().mockResolvedValue(ok(9))
    // Simuliertes Neuladen: neue Komponenteninstanz mit dem, was der Server liefert.
    const { unmount } = render(
      <Harness documentId={7} initialContent="Start" initialVersion={0} save={save} />,
    )
    await type('gespeicherter Text')
    await act(async () => {
      vi.advanceTimersByTime(1500)
    })
    await waitStatus('saved')
    const serverText = (screen.getByLabelText('Entwurfstext') as HTMLTextAreaElement).value
    unmount()

    render(<Harness documentId={7} initialContent={serverText} initialVersion={1} save={save} key="reload" />)
    expect((screen.getByLabelText('Entwurfstext') as HTMLTextAreaElement).value).toBe('gespeicherter Text')
    expect(screen.getByTestId('status').textContent).toBe('idle')
    expect(screen.getByTestId('dirty').textContent).toBe('false')
    expect(screen.getByTestId('version').textContent).toBe('1')
  })

  it('speichert Patiententexte nicht in localStorage/sessionStorage', async () => {
    for (const name of ['localStorage', 'sessionStorage']) {
      const data = new Map<string, string>()
      vi.stubGlobal(name, {
        get length() {
          return data.size
        },
        setItem: vi.fn((key: string, value: string) => data.set(key, value)),
        getItem: (key: string) => data.get(key) ?? null,
        key: (i: number) => [...data.keys()][i] ?? null,
      })
    }
    const save = vi.fn().mockResolvedValue(ok(1))
    render(<Harness documentId={7} initialContent="Start" initialVersion={0} save={save} />)

    await type('Patientenbezogener Entwurfstext')
    await act(async () => {
      vi.advanceTimersByTime(1500)
    })
    await waitStatus('saved')

    expect(localStorage.setItem).not.toHaveBeenCalled()
    expect(sessionStorage.setItem).not.toHaveBeenCalled()
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
    for (const store of [localStorage, sessionStorage]) {
      for (let i = 0; i < store.length; i++) {
        expect(store.getItem(store.key(i) as string) ?? '').not.toContain('Patientenbezogener')
      }
    }
  })

  it('deaktiviert (keine Berechtigung): weder gespeichert noch gewarnt', async () => {
    const save = vi.fn().mockResolvedValue(ok(1))
    // enabled=false entspricht "kein DOCUMENT_UPDATE / nicht DRAFT / fremder Entwurf".
    render(<Harness documentId={7} initialContent="Start" initialVersion={0} save={save} enabled={false} />)

    await type('darf nicht gespeichert werden')
    await act(async () => {
      vi.advanceTimersByTime(5000)
    })

    expect(save).not.toHaveBeenCalled()
    const event = new Event('beforeunload', { cancelable: true }) as BeforeUnloadEvent
    window.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
  })
  it('offener Konflikt wird durch retry() nicht stillschweigend überschrieben', async () => {
    const save = vi.fn().mockRejectedValue(
      new DraftConflictError('Konflikt', {
        serverContent: 'Fassung B',
        serverVersion: 4,
        serverUpdatedBy: 'drAnders',
        serverUpdatedAt: '2026-09-30T10:05:00',
      }),
    )
    let api!: UseDocumentDraft
    render(
      <Harness
        documentId={7}
        initialContent="Start"
        initialVersion={3}
        save={save}
        onReady={(d) => {
          api = d
        }}
      />,
    )

    await type('meine Fassung')
    await act(async () => {
      vi.advanceTimersByTime(1500)
    })
    await waitStatus('conflict')

    // Retry ist für Netzfehler gedacht, nicht für das Aufloesen eines Konflikts:
    // sonst wuerde der lokale Text doch wieder gesendet.
    await act(async () => {
      api.retry()
    })
    expect(save).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('status').textContent).toBe('conflict')
    expect(screen.getByTestId('conflict')).toBeTruthy()
  })

  it('Serverantwort im Elternteil überschreibt nicht den weiter getippten Text', async () => {
    // Der Elternteil spiegelt das Save-Ergebnis zurueck (initialContent aendert sich).
    // Eine noch laufende Antwort darf den inzwischen weiter getippten Text nicht loeschen.
    const save = vi.fn().mockImplementation(async () => ok(1))
    let api!: UseDocumentDraft
    const { rerender } = render(
      <Harness
        documentId={7}
        initialContent="A"
        initialVersion={0}
        save={save}
        onReady={(d) => {
          api = d
        }}
      />,
    )

    await type('A1')
    await act(async () => {
      await api.flush()
    })
    // Elternteil spiegelt Version 1 zurueck...
    rerender(
      <Harness
        documentId={7}
        initialContent="A1"
        initialVersion={1}
        save={save}
        onReady={(d) => {
          api = d
        }}
      />,
    )
    // ...während der Nutzer schon weiter tippt.
    await type('A1 waehrend des Speicherns')
    rerender(
      <Harness
        documentId={7}
        initialContent="A1"
        initialVersion={1}
        save={save}
        onReady={(d) => {
          api = d
        }}
      />,
    )

    expect((screen.getByLabelText('Entwurfstext') as HTMLTextAreaElement).value).toBe(
      'A1 waehrend des Speicherns',
    )
    expect(screen.getByTestId('status').textContent).toBe('unsaved')
  })

  it('flush() wartet einen laufenden Save ab und sichert danach erneut', async () => {
    const save = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            setTimeout(() => resolve(ok(1)), 500)
          }),
      )
      .mockResolvedValueOnce(ok(2))
    let api!: UseDocumentDraft
    render(
      <Harness
        documentId={7}
        initialContent="A"
        initialVersion={0}
        save={save}
        onReady={(d) => {
          api = d
        }}
      />,
    )

    await type('A1')
    await act(async () => {
      vi.advanceTimersByTime(1500)
    })
    await waitStatus('saving')

    // Waehrend des Speicherns weiter tippen, dann sofort flush (z. B. Freigabe).
    await type('A2')
    let flushed: boolean | null = null
    await act(async () => {
      flushed = await api.flush()
      await vi.advanceTimersByTimeAsync(1500)
    })

    expect(flushed).toBe(true)
    expect(save).toHaveBeenCalledTimes(2)
    // Der zweite Sendetrag ist der aktuelle Text gegen die bestätigte Version 1.
    expect(save).toHaveBeenLastCalledWith(7, 'A2', 1)
    await waitStatus('saved')
  })

  it('Dokumentwechsel setzt Text, Version und Status zurück', async () => {
    const save = vi.fn().mockResolvedValue(ok(1))
    const { rerender } = render(<Harness documentId={7} initialContent="A" initialVersion={0} save={save} />)

    await type('Entwurf 7')
    await act(async () => {
      vi.advanceTimersByTime(1500)
    })
    await waitStatus('saved')

    rerender(<Harness documentId={8} initialContent="B" initialVersion={0} save={save} />)

    expect((screen.getByLabelText('Entwurfstext') as HTMLTextAreaElement).value).toBe('B')
    expect(screen.getByTestId('version').textContent).toBe('0')
    expect(screen.getByTestId('status').textContent).toBe('idle')
    expect(screen.getByTestId('dirty').textContent).toBe('false')
  })
})
