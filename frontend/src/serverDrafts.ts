import { api } from './api'

type Entry = { key: string; content: string | null; revision: string | null }
const records = new Map<string, Entry>()
let epoch = 0
let pending = 0
const failures = new Set<string>()
const listeners = new Set<() => void>()
const changes = new Map<
  string,
  {
    content: string | null
    waiters: { resolve: () => void; reject: (e: Error) => void }[]
    timer: ReturnType<typeof setTimeout>
  }
>()
const queues = new Map<string, Promise<void>>()
const emit = () => listeners.forEach((listener) => listener())
export const serverDrafts = {
  async initialize() {
    const started = ++epoch
    records.clear()
    failures.clear()
    const entries = await api.workspaceDrafts()
    if (started !== epoch) throw new Error('Sitzung wurde beendet')
    for (const entry of entries) records.set(entry.key, entry)
    emit()
  },
  clear() {
    epoch++
    records.clear()
    failures.clear()
    for (const change of changes.values()) {
      clearTimeout(change.timer)
      change.waiters.forEach(({ reject }) => reject(new Error('Sitzung beendet')))
    }
    changes.clear()
    emit()
  },
  getItem(key: string) {
    return records.get(key)?.content ?? null
  },
  async refreshAll() {
    if (pending) throw new Error('Bitte die laufende Sicherung abwarten')
    const started = epoch
    const entries = await api.workspaceDrafts()
    if (started !== epoch || pending) throw new Error('Entwurf wurde zwischenzeitlich geändert')
    records.clear()
    for (const entry of entries) records.set(entry.key, entry)
  },
  async refresh(key: string) {
    if (pending) throw new Error('Bitte die laufende Sicherung abwarten')
    const started = epoch
    const entries = await api.workspaceDrafts()
    if (started !== epoch || pending) throw new Error('Entwurf wurde zwischenzeitlich geändert')
    const entry = entries.find((item) => item.key === key)
    if (entry) records.set(key, entry)
    else records.delete(key)
    failures.delete(key)
    emit()
  },
  keys() {
    return [...records.values()].filter((entry) => entry.content !== null).map((entry) => entry.key)
  },
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  },
  status() {
    return { pending, failure: failures.size > 0 }
  },
  setItem(key: string, content: string | null): Promise<void> {
    const started = epoch
    pending++
    emit()
    return new Promise<void>((resolve, reject) => {
      const previous = changes.get(key)
      if (previous) clearTimeout(previous.timer)
      const waiters = [...(previous?.waiters ?? []), { resolve, reject }]
      const timer = setTimeout(() => {
        changes.delete(key)
        const operation = (queues.get(key) ?? Promise.resolve())
          .catch(() => undefined)
          .then(async () => {
            if (started !== epoch) throw new Error('Sitzung beendet')
            const entry = await api.saveWorkspaceDraft(key, content, records.get(key)?.revision ?? null)
            if (started !== epoch) throw new Error('Sitzung beendet')
            records.set(key, entry)
            failures.delete(key)
          })
        queues.set(key, operation)
        void operation
          .then(
            () => waiters.forEach((waiter) => waiter.resolve()),
            (error: Error) => {
              if (started === epoch) failures.add(key)
              waiters.forEach((waiter) => waiter.reject(error))
            },
          )
          .finally(() => {
            if (queues.get(key) === operation) queues.delete(key)
          })
      }, 300)
      changes.set(key, { content, waiters, timer })
    }).finally(() => {
      pending--
      emit()
    })
  },
}
