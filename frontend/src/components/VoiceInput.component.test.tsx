// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { VoiceInput, VoiceTextarea } from './VoiceInput'

type FiredResult = {
  isFinal: boolean
  0: { transcript: string }
  length: number
}

type FiredEvent = {
  results: FiredResult[] & { length: number }
  resultIndex: number
}

/** Minimaler Mock der Web Speech API (jsdom kennt sie nicht). */
class MockRecognition {
  static instances: MockRecognition[] = []
  continuous = false
  interimResults = false
  lang = ''
  onresult: ((event: FiredEvent) => void) | null = null
  onerror: ((event: { error: string }) => void) | null = null
  onend: (() => void) | null = null
  onstart: (() => void) | null = null
  start = vi.fn(() => {
    this.onstart?.()
  })
  stop = vi.fn(() => {
    this.onend?.()
  })
  abort = vi.fn()

  constructor() {
    MockRecognition.instances.push(this)
  }

  fireResult(items: Array<{ text: string; isFinal: boolean }>, resultIndex = 0) {
    const results = items.map((item) => ({
      isFinal: item.isFinal,
      0: { transcript: item.text },
      length: 1,
    }))
    act(() => {
      this.onresult?.({ results: results as FiredEvent['results'], resultIndex })
    })
  }

  fireError(code: string) {
    act(() => {
      this.onerror?.({ error: code })
    })
  }
}

/** Alle onChange-Werte ausserhalb der Komponente gesammelt (pro Render neu
 * angelegte Arrays wuerden Aufrufe verlieren). */
let seen: string[]

function installMock() {
  MockRecognition.instances = []
  seen = []
  window.webkitSpeechRecognition = MockRecognition as unknown as typeof window.webkitSpeechRecognition
}

function uninstallMock() {
  Reflect.deleteProperty(window, 'webkitSpeechRecognition')
  Reflect.deleteProperty(window, 'SpeechRecognition')
}

function Harness({ initial = '', textarea = false }: { initial?: string; textarea?: boolean }) {
  const [value, setValue] = useState(initial)
  const Component = textarea ? VoiceTextarea : VoiceInput
  return (
    <Component
      value={value}
      onChange={(next) => {
        seen.push(next)
        setValue(next)
      }}
      aria-label="Notizen"
    />
  )
}

function fieldValue(): string {
  return (screen.getByRole('textbox', { name: 'Notizen' }) as HTMLInputElement).value
}

beforeEach(installMock)

afterEach(() => {
  cleanup()
  uninstallMock()
})

describe('VoiceInput ohne Speech-API', () => {
  it('zeigt nur das Feld ohne Aufnahme-Button', () => {
    uninstallMock()
    render(<Harness />)
    expect(screen.getByRole('textbox', { name: 'Notizen' })).toBeTruthy()
    expect(screen.queryByRole('button')).toBeNull()
  })
})

describe('VoiceInput mit Speech-API', () => {
  it('startet per Klick und bricht nicht sofort wieder ab', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: /starten/i }))

    expect(MockRecognition.instances).toHaveLength(1)
    expect(MockRecognition.instances[0].start).toHaveBeenCalledTimes(1)
    // Trotz Re-Renders (isListening, onChange-Closures) keine neue Instanz,
    // kein Abort der laufenden Erkennung.
    expect(MockRecognition.instances[0].abort).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: /stoppen/i })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /stoppen/i }))
    expect(MockRecognition.instances[0].stop).toHaveBeenCalledTimes(1)
    expect(MockRecognition.instances).toHaveLength(1)
  })

  it('haengt Diktat an bestehenden Text an ohne Dopplung', () => {
    render(<Harness initial="Notiz." />)
    fireEvent.click(screen.getByRole('button', { name: /starten/i }))
    const recognition = MockRecognition.instances[0]

    recognition.fireResult([{ text: 'Hallo', isFinal: false }], 0)
    // Index 0 kippt interim -> final, Index 1 kommt neu hinzu:
    // resultIndex zeigt auf die erste geaenderte Position (0).
    recognition.fireResult(
      [
        { text: 'Hallo', isFinal: true },
        { text: ' Welt', isFinal: false },
      ],
      0,
    )
    recognition.fireResult(
      [
        { text: 'Hallo', isFinal: true },
        { text: ' Welt', isFinal: true },
      ],
      1,
    )

    expect(seen.length).toBeGreaterThan(0)
    expect(seen[seen.length - 1]).toBe('Notiz. Hallo Welt')
    expect(fieldValue()).toBe('Notiz. Hallo Welt')
    for (const call of seen) {
      expect(call).not.toContain('HalloHallo')
      expect(call.startsWith('Notiz.')).toBe(true)
    }
  })

  it('zeigt einen Hinweis bei blockiertem Mikrofon', () => {
    render(<Harness />)
    fireEvent.click(screen.getByRole('button', { name: /starten/i }))
    MockRecognition.instances[0].fireError('not-allowed')
    expect(screen.getByRole('alert').textContent).toContain('Mikrofonzugriff blockiert')
  })
})

describe('VoiceTextarea mit Speech-API', () => {
  it('nimmt Diktat per Klick entgegen', () => {
    render(<Harness textarea initial="Befund:" />)
    fireEvent.click(screen.getByRole('button', { name: /starten/i }))
    MockRecognition.instances[0].fireResult([{ text: 'Knie schmerzt', isFinal: true }], 0)
    expect(seen[seen.length - 1]).toBe('Befund: Knie schmerzt')
    expect(fieldValue()).toBe('Befund: Knie schmerzt')
  })
})
