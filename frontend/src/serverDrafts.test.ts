import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { serverDrafts } from './serverDrafts'
import { api } from './api'
vi.mock('./api', () => ({ api: { workspaceDrafts: vi.fn(), saveWorkspaceDraft: vi.fn() } }))
beforeEach(async () => {
  vi.useFakeTimers()
  vi.mocked(api.workspaceDrafts).mockResolvedValue([])
  await serverDrafts.initialize()
})
afterEach(() => {
  serverDrafts.clear()
  vi.useRealTimers()
  vi.clearAllMocks()
})
it('coalesces typing and reports saved only after server acknowledgement', async () => {
  vi.mocked(api.saveWorkspaceDraft).mockImplementation(async (key, content) => ({
    key,
    content,
    revision: 'r1',
  }))
  const first = serverDrafts.setItem('key', 'A')
  const second = serverDrafts.setItem('key', 'AB')
  expect(serverDrafts.getItem('key')).toBeNull()
  expect(serverDrafts.status().pending).toBe(2)
  await vi.advanceTimersByTimeAsync(300)
  await Promise.all([first, second])
  expect(api.saveWorkspaceDraft).toHaveBeenCalledExactlyOnceWith('key', 'AB', null)
  expect(serverDrafts.getItem('key')).toBe('AB')
  expect(serverDrafts.status().pending).toBe(0)
})
it('carries revisions and retains the acknowledged value after conflicts', async () => {
  vi.mocked(api.workspaceDrafts).mockResolvedValue([{ key: 'key', content: 'server', revision: 'r1' }])
  await serverDrafts.initialize()
  vi.mocked(api.saveWorkspaceDraft).mockRejectedValue(new Error('Conflict'))
  const operation = serverDrafts.setItem('key', 'own text')
  const assertion = expect(operation).rejects.toThrow('Conflict')
  await vi.advanceTimersByTimeAsync(300)
  await assertion
  expect(api.saveWorkspaceDraft).toHaveBeenCalledWith('key', 'own text', 'r1')
  expect(serverDrafts.getItem('key')).toBe('server')
  expect(serverDrafts.status().failure).toBe(true)
})
it('rejects queued writes after logout without issuing another request', async () => {
  const operation = serverDrafts.setItem('key', 'private')
  const assertion = expect(operation).rejects.toThrow('Sitzung beendet')
  serverDrafts.clear()
  await assertion
  await vi.advanceTimersByTimeAsync(300)
  expect(api.saveWorkspaceDraft).not.toHaveBeenCalled()
  expect(serverDrafts.keys()).toEqual([])
})
it('does not restore private data when an in-flight save finishes after logout', async () => {
  let finish!: (entry: { key: string; content: string; revision: string }) => void
  vi.mocked(api.saveWorkspaceDraft).mockReturnValue(
    new Promise((resolve) => {
      finish = resolve
    }),
  )
  const operation = serverDrafts.setItem('key', 'private')
  const assertion = expect(operation).rejects.toThrow('Sitzung beendet')
  await vi.advanceTimersByTimeAsync(300)
  serverDrafts.clear()
  finish({ key: 'key', content: 'private', revision: 'r1' })
  await assertion
  expect(serverDrafts.getItem('key')).toBeNull()
})
