// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { request } from '../api'
import ProviderEventsPanel from './ProviderEventsPanel'

vi.mock('../api', () => ({ request: vi.fn() }))
afterEach(() => {
  cleanup()
  vi.resetAllMocks()
})

it('creates a test endpoint and shows server setup without collecting a secret', async () => {
  const connections: unknown[] = []
  vi.mocked(request).mockImplementation(async (path, options) => {
    if (options?.method === 'POST') {
      connections.push({
        id: 'connection',
        name: 'Praxis Test',
        provider: 'stripe',
        mode: 'test',
        disabled: false,
        secretConfigured: false,
        secretEnvironmentVariable: 'JT_PROVIDER_WEBHOOK_TEST',
        endpoint: '/api/v1/provider-events/connection',
      })
      return connections[0]
    }
    return path.endsWith('/connections') ? [...connections] : []
  })
  render(<ProviderEventsPanel />)
  await screen.findByText('Noch keine Anbieterereignisse empfangen.')
  fireEvent.change(screen.getByLabelText('Bezeichnung'), { target: { value: 'Praxis Test' } })
  fireEvent.click(screen.getByRole('button', { name: 'Event-Zugang anlegen' }))
  await screen.findByText('Signaturschlüssel fehlt')
  expect(request).toHaveBeenCalledWith('/integrations/provider-events/connections', {
    method: 'POST',
    body: JSON.stringify({ provider: 'stripe', name: 'Praxis Test', mode: 'test' }),
  })
  expect(screen.getByText('JT_PROVIDER_WEBHOOK_TEST')).toBeTruthy()
  expect(document.querySelector('input[type="password"]')).toBeNull()
})

it('reports loading failure and lets the user reload the event inbox', async () => {
  vi.mocked(request).mockRejectedValue(new Error('offline'))
  render(<ProviderEventsPanel />)
  await screen.findByRole('alert')
  vi.mocked(request).mockImplementation(async (path) =>
    path.endsWith('/connections')
      ? []
      : [
          {
            id: 'event',
            connectionName: 'Testkonto',
            provider: 'stripe',
            mode: 'test',
            eventType: 'payment_intent.succeeded',
            receivedAt: '2026-10-05T08:00:00Z',
          },
        ],
  )
  fireEvent.click(screen.getByRole('button', { name: 'Ereignisse und Status aktualisieren' }))
  await screen.findByText('payment_intent.succeeded')
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
  expect(screen.getByText('Signatur geprüft · empfangen')).toBeTruthy()
})
