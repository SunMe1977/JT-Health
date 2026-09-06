import { useEffect, useState } from 'react'
import { api } from '../api'
import type { AdminUser, PromptEntry, ProviderEntry } from '../types'

export default function Admin() {
  const [users, setUsers] = useState<AdminUser[]>([])
  const [prompts, setPrompts] = useState<PromptEntry[]>([])
  const [providers, setProviders] = useState<ProviderEntry[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([api.adminUsers(), api.adminPrompts(), api.adminProviders()])
      .then(([u, p, pr]) => {
        setUsers(u)
        setPrompts(p)
        setProviders(pr)
      })
      .catch((e: Error) => setError(e.message))
  }, [])

  return (
    <>
      <h2>Admin</h2>
      <p className="muted">Verwaltung von Benutzern, Prompt-Versionen und AI-Providern.</p>
      {error && <div className="error">{error}</div>}

      <h3 className="section-title">Benutzer</h3>
      <table>
        <thead>
          <tr>
            <th>Benutzername</th>
            <th>Anzeigename</th>
            <th>Rolle</th>
            <th>Organisation</th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td>{u.username}</td>
              <td>{u.displayName}</td>
              <td>
                <span className="badge action">{u.role}</span>
              </td>
              <td>{u.organisation}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 className="section-title">Prompt-Versionen</h3>
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Version</th>
            <th>Aktiv</th>
          </tr>
        </thead>
        <tbody>
          {prompts.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td>
              <td>v{p.version}</td>
              <td>{p.active ? 'Ja' : 'Nein'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 className="section-title">AI-Provider</h3>
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Modell</th>
            <th>Basis-URL</th>
            <th>Aktiv</th>
          </tr>
        </thead>
        <tbody>
          {providers.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td>
              <td>{p.model ?? '–'}</td>
              <td>{p.baseUrl ?? '–'}</td>
              <td>{p.active ? 'Ja' : 'Nein'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
