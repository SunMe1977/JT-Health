import { Fragment, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, roleLabel } from '../../api'
import { formatDateTime } from '../../permissions'
import { Avatar, ErrorPanel, Modal } from '../../ui'
import type { AdminUser, Role, RoleEntry, UserContact, UserPermissionsDetail } from '../../types'

import { UserEffectiveAccess } from './UserEffectiveAccess'
export function UsersTab(props: {
  users: AdminUser[]
  roles: RoleEntry[]
  details: Record<number, UserPermissionsDetail>
  detailsLoading: Record<number, boolean>
  onExpand: (id: number) => void
  onReload: () => void
  canCreateUser: boolean
  canUpdateUser: boolean
  canAssignRole: boolean
  canResetPassword: boolean
  notify: (msg: string, kind?: 'success' | 'error' | 'info') => void
}) {
  const {
    users,
    roles,
    details,
    detailsLoading,
    onExpand,
    onReload,
    canCreateUser,
    canUpdateUser,
    canResetPassword,
    notify,
  } = props
  const [q, setQ] = useState('')
  const [roleFilter, setRoleFilter] = useState<'ALL' | Role>('ALL')
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'DISABLED' | 'OVERRIDES'>('ALL')
  const [expanded, setExpanded] = useState<number | null>(null)
  const [dialog, setDialog] = useState<
    null | { type: 'create' } | { type: 'reset'; id: number; username: string }
  >(null)
  const [editUser, setEditUser] = useState<AdminUser | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  // create form state (German labels — E2E contract in users.spec.ts)
  const [newUsername, setNewUsername] = useState('')
  const [newDisplayName, setNewDisplayName] = useState('')
  const [newDisplayTouched, setNewDisplayTouched] = useState(false)
  const [newRole, setNewRole] = useState('THERAPIST')
  const [newPassword, setNewPassword] = useState('')
  const [newContact, setNewContact] = useState<UserContact>({
    firstName: null,
    lastName: null,
    email: null,
    phone: null,
    street: null,
    zipCode: null,
    city: null,
    country: null,
  })
  const [resetPassword, setResetPassword] = useState('')

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase()
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false
      if (statusFilter === 'ACTIVE' && !u.enabled) return false
      if (statusFilter === 'DISABLED' && u.enabled) return false
      if (statusFilter === 'OVERRIDES' && u.customOverrideCount === 0) return false
      if (!query) return true
      return [u.username, u.displayName, u.email ?? '', u.city ?? '', u.organisation, u.role]
        .join(' ')
        .toLowerCase()
        .includes(query)
    })
  }, [users, q, roleFilter, statusFilter])

  const toggleEnabled = async (u: AdminUser) => {
    setErr(null)
    try {
      const updated = await api.adminUpdateUser(u.id, { enabled: !u.enabled })
      notify(
        updated.enabled ? `Benutzer ${u.username} aktiviert` : `Benutzer ${u.username} deaktiviert`,
        'success',
      )
      onReload()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Status konnte nicht geändert werden')
    }
  }

  const changeRole = async (u: AdminUser, role: string) => {
    if (role === u.role) return
    setErr(null)
    try {
      const updated = await api.adminUpdateUser(u.id, { role })
      notify(`Rolle von ${u.username} geändert (${roleLabel(updated.role)})`, 'success')
      onReload()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Rolle konnte nicht geändert werden')
      onReload()
    }
  }

  const suggestDisplayName = (first: string, last: string) => {
    const suggestion = `${first.trim()} ${last.trim()}`.trim()
    if (!newDisplayTouched) setNewDisplayName(suggestion)
  }

  const createUser = async () => {
    if (busy) return
    setBusy(true)
    setErr(null)
    try {
      const created = await api.adminCreateUser(
        newUsername.trim(),
        newDisplayName.trim(),
        newRole,
        newPassword,
        newContact,
      )
      notify(`Benutzer ${created.username} angelegt`, 'success')
      setDialog(null)
      onReload()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Benutzer konnte nicht angelegt werden')
    } finally {
      setBusy(false)
    }
  }

  const saveEdit = async () => {
    if (!editUser || busy) return
    if (!editUser.displayName.trim()) {
      setErr('Anzeigename darf nicht leer sein')
      return
    }
    setBusy(true)
    setErr(null)
    try {
      await api.adminUpdateUser(editUser.id, {
        displayName: editUser.displayName.trim(),
        contact: {
          firstName: editUser.firstName,
          lastName: editUser.lastName,
          email: editUser.email,
          phone: editUser.phone,
          street: editUser.street,
          zipCode: editUser.zipCode,
          city: editUser.city,
          country: editUser.country,
        },
      })
      notify(`${editUser.username} gespeichert`, 'success')
      setEditUser(null)
      onReload()
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'User could not be saved')
    } finally {
      setBusy(false)
    }
  }

  const doReset = async () => {
    if (dialog?.type !== 'reset' || busy) return
    setBusy(true)
    setErr(null)
    try {
      await api.adminResetUserPassword(dialog.id, resetPassword)
      notify(`Passwort für ${dialog.username} zurückgesetzt`, 'success')
      setDialog(null)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Passwort konnte nicht zurückgesetzt werden')
    } finally {
      setBusy(false)
    }
  }

  const customOverrides = users.reduce((n, u) => n + u.customOverrideCount, 0)
  const admins = users.filter((u) => u.role === 'ADMIN' && u.enabled).length
  const usersWithCustom = users.filter((u) => u.customOverrideCount > 0).length

  return (
    <>
      <div className="grid stats" style={{ marginBottom: 12 }} aria-label="Permissions Overview">
        <div className="card stat">
          <h3>Users</h3>
          <div className="value">{users.length}</div>
        </div>
        <div className="card stat">
          <h3>Roles</h3>
          <div className="value">{roles.length}</div>
        </div>
        <div className="card stat">
          <h3>Individuelle Overrides</h3>
          <div className="value">{customOverrides}</div>
        </div>
        <div className="card stat">
          <h3>Admins</h3>
          <div className="value">{admins}</div>
        </div>
        <div className="card stat">
          <h3>Mit individuellen Rechten</h3>
          <div className="value">{usersWithCustom}</div>
        </div>
      </div>
      <div className="acc-toolbar" role="search">
        <input
          type="search"
          aria-label="Search users"
          placeholder="Benutzer suchen — Name, E-Mail, Stadt …"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          aria-label="Filter by role"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value as 'ALL' | Role)}
        >
          <option value="ALL">Alle Rollen</option>
          <option value="ADMIN">ADMIN</option>
          <option value="THERAPIST">THERAPIST</option>
          <option value="MITARBEITER">MITARBEITER</option>
        </select>
        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
        >
          <option value="ALL">Alle Status</option>
          <option value="ACTIVE">Aktiv</option>
          <option value="DISABLED">Deaktiviert</option>
          <option value="OVERRIDES">Mit Overrides</option>
        </select>
        <span className="acc-muted">
          {filtered.length} / {users.length} Benutzer
        </span>
        {canCreateUser && (
          <button
            onClick={() => {
              setNewUsername('')
              setNewDisplayName('')
              setNewDisplayTouched(false)
              setNewRole('THERAPIST')
              setNewPassword('')
              setNewContact({
                firstName: null,
                lastName: null,
                email: null,
                phone: null,
                street: null,
                zipCode: null,
                city: null,
                country: null,
              })
              setDialog({ type: 'create' })
            }}
          >
            Neuer Benutzer
          </button>
        )}
      </div>
      {err && <ErrorPanel message={err} />}

      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Benutzer</th>
              <th>Kontakt</th>
              <th>Rolle</th>
              <th>Organisation</th>
              <th>Status</th>
              <th>Letzte Aktivität</th>
              <th>Berechtigungen</th>
              <th>Aktionen</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((u) => (
              <Fragment key={u.id}>
                <tr>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Avatar name={u.displayName} size={28} />
                      <div>
                        <div>{u.displayName}</div>
                        <div className="muted" style={{ fontSize: 12 }}>
                          <span className="username">{u.username}</span>
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div className="muted" style={{ fontSize: 13 }}>
                      {[u.email, u.phone, u.city].filter(Boolean).join(' · ') || '–'}
                    </div>
                  </td>
                  <td>
                    <select
                      aria-label={`Rolle für ${u.username}`}
                      value={u.role}
                      onChange={(e) => void changeRole(u, e.target.value)}
                    >
                      <option value="ADMIN">Admin</option>
                      <option value="THERAPIST">Therapeut</option>
                      <option value="MITARBEITER">Mitarbeiter</option>
                    </select>
                  </td>
                  <td>{u.organisation}</td>
                  <td>
                    {u.enabled ? (
                      <span className="badge approved">Aktiv</span>
                    ) : (
                      <span className="badge">Deaktiviert</span>
                    )}
                  </td>
                  <td>
                    <span className="muted" title={u.lastActivityAt ?? 'Noch keine Aktivität'}>
                      {formatDateTime(u.lastActivityAt)}
                    </span>
                  </td>
                  <td>
                    <Link
                      to={`/admin/users/${u.id}/permissions`}
                      className="badge approved"
                      title="Permissions-Details öffnen"
                      style={{ textDecoration: 'none' }}
                    >
                      {u.permissionCount} effektiv
                    </Link>
                    {u.customOverrideCount > 0 && (
                      <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                        +{u.customOverrideCount} individuell
                      </div>
                    )}
                    <div style={{ marginTop: 4 }}>
                      <button
                        className="secondary"
                        style={{ minHeight: 28, padding: '2px 10px', fontSize: 12 }}
                        aria-expanded={expanded === u.id}
                        onClick={() => {
                          const open = expanded !== u.id
                          setExpanded(open ? u.id : null)
                          if (open) void onExpand(u.id)
                        }}
                      >
                        {expanded === u.id ? 'Zugang ▾' : 'Zugang ▸'}
                      </button>
                    </div>
                  </td>
                  <td>
                    <details
                      className="actions-menu"
                      onClick={(e) => {
                        // Menü nach Aktionswahl schließen (nativ bleibt <details> sonst offen).
                        const target = e.target as HTMLElement
                        if (target.closest('button')) {
                          e.currentTarget.removeAttribute('open')
                        }
                      }}
                    >
                      <summary aria-label={`Aktionen für ${u.username}`}>Aktionen</summary>
                      <div className="actions-menu-items">
                        <Link className="secondary" to={`/admin/users/${u.id}/permissions`}>
                          Rechte verwalten
                        </Link>
                        {canUpdateUser && (
                          <button className="secondary" onClick={() => void toggleEnabled(u)}>
                            {u.enabled ? 'Deaktivieren' : 'Aktivieren'}
                          </button>
                        )}
                        {canUpdateUser && (
                          <button className="secondary" onClick={() => setEditUser({ ...u })}>
                            Bearbeiten
                          </button>
                        )}
                        {canResetPassword && (
                          <button
                            className="secondary"
                            onClick={() => {
                              setResetPassword('')
                              setDialog({ type: 'reset', id: u.id, username: u.username })
                            }}
                          >
                            Passwort
                          </button>
                        )}
                      </div>
                    </details>
                  </td>
                </tr>
                {expanded === u.id && (
                  <tr className="effective-row">
                    <td colSpan={8}>
                      <b style={{ fontSize: 14 }}>
                        Effective Access — {u.displayName} ({u.username})
                      </b>
                      <UserEffectiveAccess
                        user={u}
                        detail={details[u.id] ?? null}
                        loading={!!detailsLoading[u.id]}
                        compact={false}
                      />
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      {filtered.length === 0 && (
        <p className="muted" style={{ marginTop: 8 }}>
          Keine Benutzer für diese Filter.
        </p>
      )}

      {dialog?.type === 'create' && (
        <Modal title="Neuer Benutzer" onClose={() => setDialog(null)}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="cc-username">Benutzername</label>
              <input
                id="cc-username"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="cc-firstname">Vorname</label>
              <input
                id="cc-firstname"
                value={newContact.firstName ?? ''}
                onChange={(e) => {
                  const v = e.target.value
                  setNewContact((c) => ({ ...c, firstName: v === '' ? null : v }))
                  suggestDisplayName(v, newContact.lastName ?? '')
                }}
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="cc-lastname">Nachname</label>
              <input
                id="cc-lastname"
                value={newContact.lastName ?? ''}
                onChange={(e) => {
                  const v = e.target.value
                  setNewContact((c) => ({ ...c, lastName: v === '' ? null : v }))
                  suggestDisplayName(newContact.firstName ?? '', v)
                }}
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="cc-displayname">Anzeigename</label>
              <input
                id="cc-displayname"
                value={newDisplayName}
                onChange={(e) => {
                  setNewDisplayName(e.target.value)
                  setNewDisplayTouched(true)
                }}
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="cc-email">E-Mail</label>
              <input
                id="cc-email"
                type="email"
                value={newContact.email ?? ''}
                onChange={(e) =>
                  setNewContact((c) => ({ ...c, email: e.target.value === '' ? null : e.target.value }))
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="cc-phone">Telefon</label>
              <input
                id="cc-phone"
                value={newContact.phone ?? ''}
                onChange={(e) =>
                  setNewContact((c) => ({ ...c, phone: e.target.value === '' ? null : e.target.value }))
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="cc-street">Straße und Hausnummer</label>
              <input
                id="cc-street"
                value={newContact.street ?? ''}
                onChange={(e) =>
                  setNewContact((c) => ({ ...c, street: e.target.value === '' ? null : e.target.value }))
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="cc-zip">PLZ</label>
              <input
                id="cc-zip"
                value={newContact.zipCode ?? ''}
                onChange={(e) =>
                  setNewContact((c) => ({ ...c, zipCode: e.target.value === '' ? null : e.target.value }))
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="cc-city">Ort</label>
              <input
                id="cc-city"
                value={newContact.city ?? ''}
                onChange={(e) =>
                  setNewContact((c) => ({ ...c, city: e.target.value === '' ? null : e.target.value }))
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="cc-country">Land</label>
              <input
                id="cc-country"
                value={newContact.country ?? ''}
                onChange={(e) =>
                  setNewContact((c) => ({
                    ...c,
                    country: e.target.value === '' ? null : e.target.value,
                  }))
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="cc-role">Rolle</label>
              <select id="cc-role" value={newRole} onChange={(e) => setNewRole(e.target.value)}>
                <option value="ADMIN">Admin</option>
                <option value="THERAPIST">Therapeut</option>
                <option value="MITARBEITER">Mitarbeiter</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="cc-password">Passwort</label>
              <input
                id="cc-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
              />
            </div>
          </div>
          <p className="muted" style={{ marginTop: 4 }}>
            Wird aus Vor-/Nachname vorgeschlagen, bleibt änderbar.
          </p>
          <p className="muted">Mindestens 8 Zeichen. Der Benutzer kann es später selbst ändern.</p>
          <button disabled={busy} onClick={() => void createUser()}>
            {busy ? 'Wird angelegt …' : 'Benutzer anlegen'}
          </button>
        </Modal>
      )}
      {editUser && (
        <Modal title={`Benutzer bearbeiten (${editUser.username})`} onClose={() => setEditUser(null)}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="cc-edit-displayname">Anzeigename</label>
              <input
                id="cc-edit-displayname"
                value={editUser.displayName}
                onChange={(e) => setEditUser({ ...editUser, displayName: e.target.value })}
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="cc-edit-firstname">Vorname</label>
              <input
                id="cc-edit-firstname"
                value={editUser.firstName ?? ''}
                onChange={(e) =>
                  setEditUser({ ...editUser, firstName: e.target.value === '' ? null : e.target.value })
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="cc-edit-lastname">Nachname</label>
              <input
                id="cc-edit-lastname"
                value={editUser.lastName ?? ''}
                onChange={(e) =>
                  setEditUser({ ...editUser, lastName: e.target.value === '' ? null : e.target.value })
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="cc-edit-email">E-Mail</label>
              <input
                id="cc-edit-email"
                type="email"
                value={editUser.email ?? ''}
                onChange={(e) =>
                  setEditUser({ ...editUser, email: e.target.value === '' ? null : e.target.value })
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="cc-edit-phone">Telefon</label>
              <input
                id="cc-edit-phone"
                value={editUser.phone ?? ''}
                onChange={(e) =>
                  setEditUser({ ...editUser, phone: e.target.value === '' ? null : e.target.value })
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="cc-edit-street">Straße und Hausnummer</label>
              <input
                id="cc-edit-street"
                value={editUser.street ?? ''}
                onChange={(e) =>
                  setEditUser({ ...editUser, street: e.target.value === '' ? null : e.target.value })
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="cc-edit-zip">PLZ</label>
              <input
                id="cc-edit-zip"
                value={editUser.zipCode ?? ''}
                onChange={(e) =>
                  setEditUser({ ...editUser, zipCode: e.target.value === '' ? null : e.target.value })
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="cc-edit-city">Ort</label>
              <input
                id="cc-edit-city"
                value={editUser.city ?? ''}
                onChange={(e) =>
                  setEditUser({ ...editUser, city: e.target.value === '' ? null : e.target.value })
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="cc-edit-country">Land</label>
              <input
                id="cc-edit-country"
                value={editUser.country ?? ''}
                onChange={(e) =>
                  setEditUser({ ...editUser, country: e.target.value === '' ? null : e.target.value })
                }
                autoComplete="off"
              />
            </div>
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <button disabled={busy} onClick={() => void saveEdit()}>
              {busy ? 'Speichert …' : 'Speichern'}
            </button>
            <button className="secondary" onClick={() => setEditUser(null)}>
              Abbrechen
            </button>
          </div>
        </Modal>
      )}
      {dialog?.type === 'reset' && (
        <Modal title={`Passwort zurücksetzen (${dialog.username})`} onClose={() => setDialog(null)}>
          <label htmlFor="cc-reset-password">Neues Passwort</label>
          <input
            id="cc-reset-password"
            type="password"
            value={resetPassword}
            onChange={(e) => setResetPassword(e.target.value)}
            autoComplete="new-password"
          />
          <p className="muted">Mindestens 8 Zeichen. Alle Sitzungen des Benutzers werden beendet.</p>
          <button disabled={busy} onClick={() => void doReset()}>
            {busy ? 'Wird gespeichert …' : 'Passwort speichern'}
          </button>
        </Modal>
      )}
    </>
  )
}

/** Shared "Effective Access" explainer for one user. */
