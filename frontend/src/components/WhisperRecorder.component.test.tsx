// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { WhisperRecorder } from './WhisperRecorder'
import { api } from '../api'
vi.mock('../api', () => ({ api: { transcribe: vi.fn() } }))
const stopTrack = vi.fn()
class Recorder {
  static isTypeSupported() {
    return true
  }
  mimeType = 'audio/webm'
  state = 'inactive'
  ondataavailable?: (event: { data: Blob }) => void
  onstop?: () => void
  start() {
    this.state = 'recording'
  }
  stop() {
    this.state = 'inactive'
    this.ondataavailable?.({ data: new Blob(['test'], { type: this.mimeType }) })
    this.onstop?.()
  }
}
const props = { patientId: 1, disabled: false, onAppend: vi.fn(), onActiveChange: vi.fn() }
beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('MediaRecorder', Recorder)
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn().mockResolvedValue({ getTracks: () => [{ stop: stopTrack }] }) },
  })
  URL.createObjectURL = vi.fn(() => 'blob:test')
  URL.revokeObjectURL = vi.fn()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})
it('previews locally, uploads only on click and requires explicit transcript acceptance', async () => {
  vi.mocked(api.transcribe).mockResolvedValue({ text: 'Testtranskript' })
  render(<WhisperRecorder {...props} />)
  fireEvent.click(screen.getByText('Whisper-Diktat auf dem Praxisserver'))
  fireEvent.click(screen.getByText('Audio aufnehmen'))
  await screen.findByText('Aufnahme beenden')
  fireEvent.click(screen.getByText('Aufnahme beenden'))
  expect(stopTrack).toHaveBeenCalled()
  expect(api.transcribe).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Transkribieren'))
  await screen.findByDisplayValue('Testtranskript')
  expect(props.onAppend).not.toHaveBeenCalled()
  fireEvent.click(screen.getByText('Transkript an Notiz anhängen'))
  expect(props.onAppend).toHaveBeenCalledWith('Testtranskript')
})
it('keeps recording available for retry after an upload error', async () => {
  vi.mocked(api.transcribe)
    .mockRejectedValueOnce(new Error('Server offline'))
    .mockResolvedValue({ text: 'Wiederholung' })
  render(<WhisperRecorder {...props} />)
  fireEvent.click(screen.getByText('Whisper-Diktat auf dem Praxisserver'))
  fireEvent.click(screen.getByText('Audio aufnehmen'))
  await screen.findByText('Aufnahme beenden')
  fireEvent.click(screen.getByText('Aufnahme beenden'))
  fireEvent.click(screen.getByText('Transkribieren'))
  await screen.findByText('Server offline')
  fireEvent.click(screen.getByText('Transkribieren'))
  await screen.findByDisplayValue('Wiederholung')
  expect(vi.mocked(api.transcribe).mock.calls[0][1]).toBe(vi.mocked(api.transcribe).mock.calls[1][1])
})
it('releases a late microphone grant after unmount', async () => {
  let grant!: (value: unknown) => void
  vi.mocked(navigator.mediaDevices.getUserMedia).mockImplementation(
    () =>
      new Promise((resolve) => {
        grant = resolve as typeof grant
      }),
  )
  const view = render(<WhisperRecorder {...props} />)
  fireEvent.click(screen.getByText('Whisper-Diktat auf dem Praxisserver'))
  fireEvent.click(screen.getByText('Audio aufnehmen'))
  view.unmount()
  await act(async () => grant({ getTracks: () => [{ stop: stopTrack }] }))
  await waitFor(() => expect(stopTrack).toHaveBeenCalled())
})
