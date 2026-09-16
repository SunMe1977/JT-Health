import { useEffect, useState } from 'react'
import { api, roleLabel } from '../api'
import { useToast, Modal, Icon } from '../ui'
import type { AdminUser } from '../types'

export default function AdminUsers() {
  const [users, setUsers] = useState<AdminUser[]>([])
  const [error, setError] = useState<string | null>(null)
  const [userDialog, setUserDialog] = useState<null | { type: 'create' } | { type: 'reset'; id: number; username: string }>(null)
  const [newUsername, setNewUsername] = useState('')
  const [newDisplayName, setNewDisplayName] = useState('')
  const [newRole, setNewRole] = useState('THERAPIST')
  const [newPassword, setNewPassword] = useState('')
  const [resetPassword, setResetPassword] = useState('')
  const [userBusy, setUserBusy] = useState(false)
  const { notify } = useToast()

  useEffect(() => {
    api.adminUsers()
      .then(setUsers)
      .catch((e: Error) => setError(e.message))
  }, [])

  const reloadUsers = async () => {
    try {
      setUsers(await api.adminUsers())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Benutzer konnten nicht geladen werden')
    }
  }

  const createUser = async () => {
    if (userBusy) return
    setUserBusy(true)
    setError(null)
    try {
      const created = await api.adminCreateUser(
        newUsername.trim(),
        newDisplayName.trim(),
        newRole,
        newPassword,
      )
      setUsers((rows) => [...rows, created].sort((a, b) => a.username.localeCompare(b.username)))
      setUserDialog(null)
      notify(`Benutzer ${created.username} angelegt`, 'success')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Benutzer konnte nicht angelegt werden')
    } finally {
      setUserBusy(false)
    }
  }

  const toggleUserEnabled = async (u: AdminUser) => {
    setError(null)
    try {
      const updated = await api.adminUpdateUser(u.id, { enabled: !u.enabled })
      setUsers((rows) => rows.map((r) => (r.id === u.id ? updated : r)))
      notify(
        updated.enabled ? `Benutzer ${u.username} aktiviert` : `Benutzer ${u.username} deaktiviert`,
        'success',
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Status konnte nicht geändert werden')
    }
  }

  const updateUserRole = async (u: AdminUser, role: string) => {
    if (role === u.role) return
    setError(null)
    try {
      const updated = await api.adminUpdateUser(u.id, { role })
      setUsers((rows) => rows.map((r) => (r.id === u.id ? updated : r)))
      notify(`Rolle von ${u.username} geändert (${roleLabel(updated.role)})`, 'success')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Rolle konnte nicht geändert werden')
      await reloadUsers()
    }
  }

  const resetUserPassword = async () => {
    if (userDialog?.type !== 'reset' || userBusy) return
    setUserBusy(true)
    setError(null)
    try {
      await api.adminResetUserPassword(userDialog.id, resetPassword)
      setUserDialog(null)
      notify(`Passwort für ${userDialog.username} zurückgesetzt`, 'success')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Passwort konnte nicht zurückgesetzt werden')
    } finally {
      setUserBusy(false)
    }
  }

  return (
    <>
      <h2>
        <Icon name="users" />
        Benutzer
      </h2>
      <p className="muted">Benutzer anlegen, Rollen vergeben, aktivieren und Passwörter zurücksetzen.</p>
      {error && <div className="error">{error}</div>}
      <div style={{ marginBottom: 12 }}>
        <button
          onClick={() => {
            setNewUsername('')
            setNewDisplayName('')
            setNewRole('THERAPIST')
            setNewPassword('')
            setUserDialog({ type: 'create' })
          }}
        >
          Neuer Benutzer
        </button>
      </div>
      <div className="table-scroll">
        <table>
        <thead>
          <tr>
            <th>Benutzername</th>
            <th>Anzeigename</th>
            <th>Rolle</th>
            <th>Organisation</th>
            <th>Status</th>
            <th>Aktionen</th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td>{u.username}</td>
              <td>{u.displayName}</td>
              <td>
                <select
                  aria-label={`Rolle für ${u.username}`}
                  value={u.role}
                  onChange={(e) => void updateUserRole(u, e.target.value)}
                >
                  <option value="ADMIN">Admin</option>
                  <option value="THERAPIST">Therapeut</option>
                  <option value="MITARBEITER">Mitarbeiter</option>
                </select>
              </td>
              <td>{u.organisation}</td>
              <td>
                <span className={u.enabled ? 'badge approved' : 'badge'}>
                  {u.enabled ? 'Aktiv' : 'Deaktiviert'}
                </span>
              </td>
              <td>
                <button
                  className="secondary"
                  onClick={() => void toggleUserEnabled(u)}
                >
                  {u.enabled ? 'Deaktivieren' : 'Aktivieren'}
                </button>{' '}
                <button
                  className="secondary"
                  onClick={() => {
                    setResetPassword('')
                    setUserDialog({ type: 'reset', id: u.id, username: u.username })
                  }}
                >
                  Passwort
                </button>
              </td>
            </tr>
          ))}
        </tbody>
        </table>
      </div>
      {userDialog?.type === 'create' && (
        <Modal title="Neuer Benutzer" onClose={() => setUserDialog(null)}>
          <label htmlFor="new-username">Benutzername</label>
          <input
            id="new-username"
            value={newUsername}
            onChange={(e) => setNewUsername(e.target.value)}
            autoComplete="off"
          />
          <label htmlFor="new-displayname">Anzeigename</label>
          <input
            id="new-displayname"
            value={newDisplayName}
            onChange={(e) => setNewDisplayName(e.target.value)}
            autoComplete="off"
          />
          <label htmlFor="new-role">Rolle</label>
          <select id="new-role" value={newRole} onChange={(e) => setNewRole(e.target.value)}>
            <option value="ADMIN">Admin</option>
            <option value="THERAPIST">Therapeut</option>
            <option value="MITARBEITER">Mitarbeiter</option>
          </select>
          <label htmlFor="new-password">Passwort</label>
          <input
            id="new-password"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
          />
          <p className="muted">Mindestens 8 Zeichen. Der Benutzer kann es später selbst ändern.</p>
          <button disabled={userBusy} onClick={() => void createUser()}>
            {userBusy ? 'Wird angelegt …' : 'Benutzer anlegen'}
          </button>
        </Modal>
      )}
      {userDialog?.type === 'reset' && (
        <Modal title={`Passwort zurücksetzen (${userDialog.username})`} onClose={() => setUserDialog(null)}>
          <label htmlFor="reset-password">Neues Passwort</label>
          <input
            id="reset-password"
            type="password"
            value={resetPassword}
            onChange={(e) => setResetPassword(e.target.value)}
            autoComplete="new-password"
          />
          <p className="muted">Mindestens 8 Zeichen. Alle Sitzungen des Benutzers werden beendet.</p>
          <button disabled={userBusy} onClick={() => void resetUserPassword()}>
            {userBusy ? 'Wird gespeichert …' : 'Passwort speichern'}
          </button>
        </Modal>
      )}
    </>
  )
}
