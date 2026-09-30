// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MicrophoneTest } from './MicrophoneTest'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('beendet eine unbeantwortete Freigabe und stoppt danach verspätete Audiostreams', async () => {
  vi.useFakeTimers()
  let resolve!: (stream: MediaStream) => void
  const stop = vi.fn()
  vi.stubGlobal('navigator', {
    mediaDevices: {
      getUserMedia: () =>
        new Promise<MediaStream>((done) => {
          resolve = done
        }),
    },
  })
  const active = vi.fn()
  render(<MicrophoneTest onActiveChange={active} />)
  fireEvent.click(screen.getByRole('button', { name: /Mikrofon testen/ }))
  await act(async () => {
    await vi.advanceTimersByTimeAsync(15000)
  })
  expect(screen.getByRole('status').textContent).toContain('Keine Mikrofonfreigabe')
  expect(active).toHaveBeenLastCalledWith(false)
  await act(async () => {
    resolve({ getTracks: () => [{ stop }] } as unknown as MediaStream)
  })
  expect(stop).toHaveBeenCalledOnce()
})

it('stoppt verspätet freigegebene Mikrofone nach Schließen des Fensters', async () => {
  let resolve!: (stream: MediaStream) => void
  const stop = vi.fn()
  vi.stubGlobal('navigator', {
    mediaDevices: {
      getUserMedia: () =>
        new Promise<MediaStream>((done) => {
          resolve = done
        }),
    },
  })
  const view = render(<MicrophoneTest onActiveChange={vi.fn()} />)
  fireEvent.click(screen.getByRole('button', { name: /Mikrofon testen/ }))
  view.unmount()
  await act(async () => {
    resolve({ getTracks: () => [{ stop }] } as unknown as MediaStream)
  })
  expect(stop).toHaveBeenCalledOnce()
})

it('zeigt verweigerte Berechtigungen und gibt den Diktatknopf wieder frei', async () => {
  vi.stubGlobal('navigator', {
    mediaDevices: { getUserMedia: vi.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError')) },
  })
  const active = vi.fn()
  render(<MicrophoneTest onActiveChange={active} />)
  fireEvent.click(screen.getByRole('button', { name: /Mikrofon testen/ }))
  await waitFor(() => expect(screen.getByRole('status').textContent).toContain('blockiert'))
  expect(active).toHaveBeenLastCalledWith(false)
})
