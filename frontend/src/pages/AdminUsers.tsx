import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, roleLabel } from '../api'
import { ROLE_PERMISSIONS } from '../rolePermissions'
import { detailFromCatalog, formatDateTime, groupByCategory, type CategoryGroup } from '../permissions'
import { useToast, Modal, Icon, Avatar } from '../ui'
import type {
  AdminUser,
  PermissionCatalogEntry,
  PermissionsOverview,
  Role,
  RoleEntry,
  UserContact,
} from '../types'

export default function AdminUsers() {
  const [users, setUsers] = useState<AdminUser[]>([])
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'users' | 'roles'>('users')
  const [overview, setOverview] = useState<PermissionsOverview | null>(null)
  const [roles, setRoles] = useState<RoleEntry[]>([])
  const [catalog, setCatalog] = useState<PermissionCatalogEntry[]>([])
  const [openRole, setOpenRole] = useState<string | null>(null)
  const [userDialog, setUserDialog] = useState<
    null | { type: 'create' } | { type: 'reset'; id: number; username: string }
  >(null)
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
  const [editUser, setEditUser] = useState<AdminUser | null>(null)
  const [editBusy, setEditBusy] = useState(false)
  const [resetPassword, setResetPassword] = useState('')
  const [userBusy, setUserBusy] = useState(false)
  const { notify } = useToast()

  useEffect(() => {
    api
      .adminUsers()
      .then(setUsers)
      .catch((e: Error) => setError(e.message))
    api
      .permissionsOverview()
      .then(setOverview)
      .catch(() => undefined)
    api
      .permissionRoles()
      .then(setRoles)
      .catch(() => undefined)
    api
      .permissionCatalog()
      .then(setCatalog)
      .catch(() => undefined)
  }, [])

  const reloadUsers = async () => {
    try {
      setUsers(await api.adminUsers())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Benutzer konnten nicht geladen werden')
    }
  }

  const suggestDisplayName = (first: string, last: string) => {
    const suggestion = `${first.trim()} ${last.trim()}`.trim()
    if (!newDisplayTouched) setNewDisplayName(suggestion)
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
        newContact,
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

  const saveEditUser = async () => {
    if (!editUser || editBusy) return
    if (!editUser.displayName.trim()) {
      setError('Anzeigename darf nicht leer sein')
      return
    }
    setEditBusy(true)
    setError(null)
    try {
      const updated = await api.adminUpdateUser(editUser.id, {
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
      setUsers((rows) => rows.map((r) => (r.id === updated.id ? updated : r)))
      setEditUser(null)
      notify(`Benutzer ${updated.username} gespeichert`, 'success')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Benutzer konnte nicht gespeichert werden')
    } finally {
      setEditBusy(false)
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
        Benutzer & Rollen
      </h2>
      <p className="muted">
        Benutzer anlegen, Rollen vergeben, aktivieren und Passwörter zurücksetzen. Rolle wählen → effektive
        Standard-Permissions werden automatisch bestimmt (Backend ist alleinige Sicherheitsinstanz; diese
        Anzeige dient nur der Übersicht).
      </p>
      <div className="row" role="tablist" aria-label="Verwaltung" style={{ marginBottom: 12 }}>
        <button
          role="tab"
          aria-selected={tab === 'users'}
          className={tab === 'users' ? undefined : 'secondary'}
          onClick={() => setTab('users')}
        >
          Benutzer
        </button>
        <button
          role="tab"
          aria-selected={tab === 'roles'}
          className={tab === 'roles' ? undefined : 'secondary'}
          onClick={() => setTab('roles')}
        >
          Rollen
        </button>
      </div>
      {error && <div className="error">{error}</div>}
      {tab === 'users' && overview && (
        <div className="grid stats" style={{ marginBottom: 12 }} aria-label="Permissions Overview">
          <OverviewCard label="Users" value={overview.users} />
          <OverviewCard label="Roles" value={overview.roles} />
          <OverviewCard label="Custom permission overrides" value={overview.customOverrides} />
          <OverviewCard label="Admins" value={overview.admins} />
          <OverviewCard label="Users with custom permissions" value={overview.usersWithCustomPermissions} />
        </div>
      )}
      {tab === 'users' && (
        <>
          <div style={{ marginBottom: 12 }}>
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
                {users.map((u) => (
                  <tr key={u.id}>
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
                        onChange={(e) => void updateUserRole(u, e.target.value)}
                      >
                        <option value="ADMIN">Admin</option>
                        <option value="THERAPIST">Therapeut</option>
                        <option value="MITARBEITER">Mitarbeiter</option>
                      </select>
                      <details>
                        <summary className="muted">
                          {(ROLE_PERMISSIONS[u.role as Role] ?? []).length} Permissions
                        </summary>
                        <div className="muted" style={{ maxWidth: 320, whiteSpace: 'normal' }}>
                          {(ROLE_PERMISSIONS[u.role as Role] ?? []).join(', ')}
                        </div>
                      </details>
                    </td>
                    <td>{u.organisation}</td>
                    <td>
                      <span className={u.enabled ? 'badge approved' : 'badge'}>
                        {u.enabled ? 'Aktiv' : 'Deaktiviert'}
                      </span>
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
                          <button className="secondary" onClick={() => void toggleUserEnabled(u)}>
                            {u.enabled ? 'Deaktivieren' : 'Aktivieren'}
                          </button>
                          <button className="secondary" onClick={() => setEditUser({ ...u })}>
                            Bearbeiten
                          </button>
                          <button
                            className="secondary"
                            onClick={() => {
                              setResetPassword('')
                              setUserDialog({ type: 'reset', id: u.id, username: u.username })
                            }}
                          >
                            Passwort
                          </button>
                        </div>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {tab === 'roles' && (
        <RolesSection roles={roles} catalog={catalog} openRole={openRole} onToggle={setOpenRole} />
      )}
      {userDialog?.type === 'create' && (
        <Modal title="Neuer Benutzer" onClose={() => setUserDialog(null)}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="new-username">Benutzername</label>
              <input
                id="new-username"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="new-firstname">Vorname</label>
              <input
                id="new-firstname"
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
              <label htmlFor="new-lastname">Nachname</label>
              <input
                id="new-lastname"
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
              <label htmlFor="new-displayname">Anzeigename</label>
              <input
                id="new-displayname"
                value={newDisplayName}
                onChange={(e) => {
                  setNewDisplayName(e.target.value)
                  setNewDisplayTouched(true)
                }}
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="new-email">E-Mail</label>
              <input
                id="new-email"
                type="email"
                value={newContact.email ?? ''}
                onChange={(e) =>
                  setNewContact((c) => ({ ...c, email: e.target.value === '' ? null : e.target.value }))
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="new-phone">Telefon</label>
              <input
                id="new-phone"
                value={newContact.phone ?? ''}
                onChange={(e) =>
                  setNewContact((c) => ({ ...c, phone: e.target.value === '' ? null : e.target.value }))
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="new-street">Straße und Hausnummer</label>
              <input
                id="new-street"
                value={newContact.street ?? ''}
                onChange={(e) =>
                  setNewContact((c) => ({ ...c, street: e.target.value === '' ? null : e.target.value }))
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="new-zip">PLZ</label>
              <input
                id="new-zip"
                value={newContact.zipCode ?? ''}
                onChange={(e) =>
                  setNewContact((c) => ({ ...c, zipCode: e.target.value === '' ? null : e.target.value }))
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="new-city">Ort</label>
              <input
                id="new-city"
                value={newContact.city ?? ''}
                onChange={(e) =>
                  setNewContact((c) => ({ ...c, city: e.target.value === '' ? null : e.target.value }))
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="new-country">Land</label>
              <input
                id="new-country"
                value={newContact.country ?? ''}
                onChange={(e) =>
                  setNewContact((c) => ({ ...c, country: e.target.value === '' ? null : e.target.value }))
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="new-role">Rolle</label>
              <select id="new-role" value={newRole} onChange={(e) => setNewRole(e.target.value)}>
                <option value="ADMIN">Admin</option>
                <option value="THERAPIST">Therapeut</option>
                <option value="MITARBEITER">Mitarbeiter</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="new-password">Passwort</label>
              <input
                id="new-password"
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
          <button disabled={userBusy} onClick={() => void createUser()}>
            {userBusy ? 'Wird angelegt …' : 'Benutzer anlegen'}
          </button>
        </Modal>
      )}
      {editUser && (
        <Modal title={`Benutzer bearbeiten (${editUser.username})`} onClose={() => setEditUser(null)}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="edit-displayname">Anzeigename</label>
              <input
                id="edit-displayname"
                value={editUser.displayName}
                onChange={(e) => setEditUser({ ...editUser, displayName: e.target.value })}
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="edit-firstname">Vorname</label>
              <input
                id="edit-firstname"
                value={editUser.firstName ?? ''}
                onChange={(e) =>
                  setEditUser({ ...editUser, firstName: e.target.value === '' ? null : e.target.value })
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="edit-lastname">Nachname</label>
              <input
                id="edit-lastname"
                value={editUser.lastName ?? ''}
                onChange={(e) =>
                  setEditUser({ ...editUser, lastName: e.target.value === '' ? null : e.target.value })
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="edit-email">E-Mail</label>
              <input
                id="edit-email"
                type="email"
                value={editUser.email ?? ''}
                onChange={(e) =>
                  setEditUser({ ...editUser, email: e.target.value === '' ? null : e.target.value })
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="edit-phone">Telefon</label>
              <input
                id="edit-phone"
                value={editUser.phone ?? ''}
                onChange={(e) =>
                  setEditUser({ ...editUser, phone: e.target.value === '' ? null : e.target.value })
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="edit-street">Straße und Hausnummer</label>
              <input
                id="edit-street"
                value={editUser.street ?? ''}
                onChange={(e) =>
                  setEditUser({ ...editUser, street: e.target.value === '' ? null : e.target.value })
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="edit-zip">PLZ</label>
              <input
                id="edit-zip"
                value={editUser.zipCode ?? ''}
                onChange={(e) =>
                  setEditUser({ ...editUser, zipCode: e.target.value === '' ? null : e.target.value })
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="edit-city">Ort</label>
              <input
                id="edit-city"
                value={editUser.city ?? ''}
                onChange={(e) =>
                  setEditUser({ ...editUser, city: e.target.value === '' ? null : e.target.value })
                }
                autoComplete="off"
              />
            </div>
            <div className="field">
              <label htmlFor="edit-country">Land</label>
              <input
                id="edit-country"
                value={editUser.country ?? ''}
                onChange={(e) =>
                  setEditUser({ ...editUser, country: e.target.value === '' ? null : e.target.value })
                }
                autoComplete="off"
              />
            </div>
          </div>
          <div className="row" style={{ marginTop: 12 }}>
            <button disabled={editBusy} onClick={() => void saveEditUser()}>
              {editBusy ? 'Speichert …' : 'Speichern'}
            </button>
            <button className="secondary" disabled={editBusy} onClick={() => setEditUser(null)}>
              Abbrechen
            </button>
          </div>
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

function OverviewCard({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="card stat">
      <h3>{label}</h3>
      <div className="value">{value}</div>
    </div>
  )
}

function RolesSection({
  roles,
  catalog,
  openRole,
  onToggle,
}: {
  roles: RoleEntry[]
  catalog: PermissionCatalogEntry[]
  openRole: string | null
  onToggle: (role: string | null) => void
}) {
  if (roles.length === 0) {
    return <p className="muted">Rollen werden geladen …</p>
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <p className="muted" style={{ margin: 0 }}>
        Standardrechte je Rolle (Single Source: Backend-Matrix). Rollen-Defaults sind schreibgeschützt —
        individuelle Abweichungen werden pro Benutzer unter „Rechte verwalten“ gepflegt. Rollenänderungen
        wirken organisationsweit und werden auditiert.
      </p>
      {roles.map((r) => {
        const granted = new Set(r.permissions)
        const groups: CategoryGroup<{ key: string; category: string; effective?: boolean }>[] =
          groupByCategory(detailFromCatalog(catalog, granted))
        const open = openRole === r.role
        return (
          <div key={r.role} className="card" style={{ padding: '12px 16px' }}>
            <button
              className="secondary"
              style={{ width: '100%', textAlign: 'left' }}
              aria-expanded={open}
              onClick={() => onToggle(open ? null : r.role)}
            >
              <Icon name="shield" size={15} /> {r.role} · {r.permissionCount} permissions {open ? '▾' : '▸'}
            </button>
            {open && (
              <div style={{ marginTop: 12 }}>
                {groups.map((g) => (
                  <div key={g.meta.key} style={{ marginBottom: 10 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <Icon name={g.meta.icon} size={15} />
                      <b>{g.meta.label}</b>
                      <span className="muted" style={{ fontSize: 12 }}>
                        {g.enabled} / {g.total} enabled
                      </span>
                    </div>
                    <ul style={{ margin: 0, paddingLeft: 18 }}>
                      {g.entries.map((e) => (
                        <li key={e.key} style={{ fontSize: 13 }}>
                          <span className={e.effective ? 'badge approved' : 'badge'}>
                            {e.effective ? '✓' : '✕'}
                          </span>{' '}
                          <span className="muted">{e.key}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
