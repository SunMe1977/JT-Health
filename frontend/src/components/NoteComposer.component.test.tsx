// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { NoteComposer } from './NoteComposer'
import { noteDraftKey } from '../hooks/useNoteDraft'
import { api } from '../api'

vi.mock('../api', () => ({ api: { addNote: vi.fn() } }))

const key = noteDraftKey('Praxis A', 'therapeut', 2)
const props = {
  storageKey: key,
  patientId: 2,
  patientName: 'Demo Patient',
  canGenerate: true,
  onClose: vi.fn(),
  onSaved: vi.fn(),
}
const field = () => screen.getByRole('textbox', { name: 'Notiztext' }) as HTMLTextAreaElement

beforeEach(() => {
  const data = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
    clear: () => data.clear(),
  })
  vi.clearAllMocks()
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Notizfenster', () => {
  it('bietet nach Speicherfehler einen erneuten lokalen Versuch an', async () => {
    const write = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    render(<NoteComposer {...props} />)
    fireEvent.change(field(), { target: { value: 'Text bleibt erhalten' } })
    expect(screen.getByText(/Entwurf nicht gesichert/)).toBeTruthy()
    write.mockRestore()
    fireEvent.click(screen.getByRole('button', { name: 'Lokale Sicherung erneut versuchen' }))
    await waitFor(() => expect(localStorage.getItem(key)).toContain('Text bleibt erhalten'))
    expect(field().value).toBe('Text bleibt erhalten')
  })

  it('kopiert Text und markiert ihn bei verweigerter Zwischenablage zur manuellen Rettung', async () => {
    const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('denied'))
    vi.stubGlobal('navigator', { onLine: true, clipboard: { writeText } })
    render(<NoteComposer {...props} />)
    fireEvent.change(field(), { target: { value: 'Sicherheitskopie' } })
    fireEvent.click(screen.getByRole('button', { name: 'Notiztext kopieren' }))
    await screen.findByText('Notiztext in die Zwischenablage kopiert.')
    expect(writeText).toHaveBeenCalledWith('Sicherheitskopie')
    fireEvent.click(screen.getByRole('button', { name: 'Notiztext kopieren' }))
    await screen.findByText(/Text ist markiert/)
    expect(field().selectionStart).toBe(0)
    expect(field().selectionEnd).toBe(field().value.length)
  })
  it('wartet beim Schließen auf das letzte Sprachergebnis', async () => {
    let recognition: FakeSpeech
    class FakeSpeech {
      onstart: (() => void) | null = null
      onend: (() => void) | null = null
      onresult: ((event: unknown) => void) | null = null
      start() {
        this.onstart?.()
      }
      stop = vi.fn()
      abort = vi.fn()
      constructor() {
        recognition = this
      }
    }
    vi.stubGlobal('SpeechRecognition', FakeSpeech)
    render(<NoteComposer {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Spracherkennung starten' }))
    fireEvent.click(screen.getByRole('button', { name: 'Schließen' }))
    expect(recognition!.stop).toHaveBeenCalled()
    expect(props.onClose).not.toHaveBeenCalled()
    await act(async () => {
      recognition!.onresult?.({
        resultIndex: 0,
        results: [{ isFinal: true, 0: { transcript: 'Letzter Satz' } }],
      })
      recognition!.onend?.()
    })
    await waitFor(() => expect(props.onClose).toHaveBeenCalledOnce())
    expect(localStorage.getItem(key)).toContain('Letzter Satz')
  })
  it('verwendet nach unklarem Speicherfehler und erneutem Öffnen dieselbe Speicher-ID', async () => {
    vi.mocked(api.addNote).mockRejectedValue(new Error('Verbindung verloren'))
    const view = render(<NoteComposer {...props} />)
    fireEvent.change(field(), { target: { value: 'Unklarer Speicherstatus' } })
    fireEvent.click(screen.getByRole('button', { name: 'Notiz speichern' }))
    await screen.findByRole('alert')
    const requestKey = vi.mocked(api.addNote).mock.calls[0][2]
    view.unmount()
    render(<NoteComposer {...props} />)
    fireEvent.click(screen.getByRole('button', { name: 'Notiz speichern' }))
    await waitFor(() => expect(api.addNote).toHaveBeenCalledTimes(2))
    expect(vi.mocked(api.addNote).mock.calls[1][2]).toBe(requestKey)
  })

  it('blockiert überlange Notizen ohne den Text abzuschneiden', () => {
    render(<NoteComposer {...props} />)
    fireEvent.change(field(), { target: { value: 'x'.repeat(10001) } })
    expect(field().value.length).toBe(10001)
    expect((screen.getByRole('button', { name: 'Notiz speichern' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByRole('alert').textContent).toContain('kürzen')
  })
  it('erkennt andere Tabs und überschreibt deren Entwurf erst nach Entscheidung', () => {
    render(<NoteComposer {...props} />)
    fireEvent.change(field(), { target: { value: 'Meine Eingabe' } })
    const other = JSON.stringify({ text: 'Anderer Tab', savedAt: new Date().toISOString() })
    localStorage.setItem(key, other)
    act(() => window.dispatchEvent(new StorageEvent('storage', { key, newValue: other })))
    fireEvent.change(field(), { target: { value: 'Meine neue Eingabe' } })
    expect(localStorage.getItem(key)).toBe(other)
    expect((screen.getByRole('button', { name: 'Notiz speichern' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Meine Eingabe behalten und lokal sichern' }))
    expect(localStorage.getItem(key)).toContain('Meine neue Eingabe')
  })

  it('lässt einen gespeicherten Entwurf bei fehlgeschlagener Bereinigung nicht erneut senden', async () => {
    vi.mocked(api.addNote).mockResolvedValue({
      id: 1,
      patientId: 2,
      body: 'Gespeichert',
      author: 'therapeut',
      createdAt: '',
    })
    render(<NoteComposer {...props} />)
    fireEvent.change(field(), { target: { value: 'Gespeichert' } })
    const remove = vi.spyOn(localStorage, 'removeItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    fireEvent.click(screen.getByRole('button', { name: 'Notiz speichern' }))
    await screen.findByRole('button', { name: 'Lokalen Entwurf bereinigen und schließen' })
    fireEvent.click(screen.getByRole('button', { name: 'Schließen' }))
    expect(props.onClose).not.toHaveBeenCalled()
    expect(props.onSaved).not.toHaveBeenCalled()
    remove.mockRestore()
    fireEvent.click(screen.getByRole('button', { name: 'Lokalen Entwurf bereinigen und schließen' }))
    await waitFor(() => expect(props.onSaved).toHaveBeenCalledWith('Gespeichert', false))
    expect(api.addNote).toHaveBeenCalledOnce()
    expect(localStorage.getItem(key)).toBeNull()
  })

  it('sichert offline lokal und erlaubt das Tastenkürzel erst nach Wiederverbindung', async () => {
    vi.mocked(api.addNote).mockResolvedValue({
      id: 1,
      patientId: 2,
      body: 'Offline',
      author: 'therapeut',
      createdAt: '',
    })
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    render(<NoteComposer {...props} />)
    fireEvent.change(field(), { target: { value: 'Offline' } })
    fireEvent.keyDown(field(), { key: 'Enter', ctrlKey: true })
    expect(api.addNote).not.toHaveBeenCalled()
    expect(localStorage.getItem(key)).toContain('Offline')
    expect(screen.getByText(/Zuletzt lokal gesichert/)).toBeTruthy()
    online.mockReturnValue(true)
    act(() => window.dispatchEvent(new Event('online')))
    fireEvent.keyDown(field(), { key: 'Enter', metaKey: true })
    await waitFor(() => expect(props.onSaved).toHaveBeenCalledWith('Offline', false))
  })

  it('stellt einen verworfenen Entwurf innerhalb des offenen Fensters wieder her', async () => {
    render(<NoteComposer {...props} />)
    fireEvent.change(field(), { target: { value: 'Wiederherstellen' } })
    fireEvent.click(screen.getByRole('button', { name: 'Entwurf verwerfen' }))
    fireEvent.click(screen.getByRole('button', { name: 'Entwurf endgültig verwerfen' }))
    expect(localStorage.getItem(key)).toBeNull()
    fireEvent.click(await screen.findByRole('button', { name: 'Verwerfen rückgängig machen' }))
    expect(field().value).toBe('Wiederherstellen')
    expect(localStorage.getItem(key)).toContain('Wiederherstellen')
    expect(document.activeElement).toBe(field())
  })
  it('sichert beim Schreiben, erhaelt Fokus und stellt nach erneutem Öffnen wieder her', async () => {
    const view = render(<NoteComposer {...props} />)
    expect(document.activeElement).toBe(field())
    fireEvent.change(field(), { target: { value: 'Entwurf A' } })
    expect(document.activeElement).toBe(field())
    fireEvent.click(screen.getByRole('button', { name: 'Schließen' }))
    await waitFor(() => expect(props.onClose).toHaveBeenCalledOnce())
    view.unmount()
    render(<NoteComposer {...props} />)
    expect(field().value).toBe('Entwurf A')
    expect(screen.getByText(/Noch nicht als Notiz gespeichert/)).toBeTruthy()
  })

  it('trennt Entwürfe nach Praxis, Benutzer und Patient', () => {
    localStorage.setItem(key, JSON.stringify({ text: 'Privater Entwurf' }))
    const otherKeys = [
      noteDraftKey('Praxis B', 'therapeut', 2),
      noteDraftKey('Praxis A', 'admin', 2),
      noteDraftKey('Praxis A', 'therapeut', 3),
    ]
    for (const storageKey of otherKeys) {
      const view = render(<NoteComposer {...props} storageKey={storageKey} />)
      expect(field().value).toBe('')
      view.unmount()
    }
  })

  it('behaelt Text bei Serverfehler und loescht erst nach erfolgreichem Speichern', async () => {
    vi.mocked(api.addNote)
      .mockRejectedValueOnce(new Error('Server nicht erreichbar'))
      .mockResolvedValueOnce({ id: 1, patientId: 2, body: 'Notiz A', author: 'therapeut', createdAt: '' })
    render(<NoteComposer {...props} />)
    fireEvent.change(field(), { target: { value: 'Notiz A' } })
    fireEvent.click(screen.getByRole('button', { name: 'Notiz speichern' }))
    await screen.findByRole('alert')
    expect(field().value).toBe('Notiz A')
    expect(localStorage.getItem(key)).toContain('Notiz A')
    expect(props.onSaved).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Speichern und Dokumentation vorbereiten' }))
    await waitFor(() => expect(props.onSaved).toHaveBeenCalledWith('Notiz A', true))
    expect(localStorage.getItem(key)).toBeNull()
  })

  it('verschweigt einen Speicherfehler nicht und verhindert Verlust beim Schließen', async () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new Error('quota')
    })
    render(<NoteComposer {...props} />)
    fireEvent.change(field(), { target: { value: 'Nicht gesichert' } })
    fireEvent.click(screen.getByRole('button', { name: 'Schließen' }))
    expect(props.onClose).not.toHaveBeenCalled()
    expect((await screen.findByRole('alert')).textContent).toContain('nicht gesichert')
    expect(field().value).toBe('Nicht gesichert')
  })
})
