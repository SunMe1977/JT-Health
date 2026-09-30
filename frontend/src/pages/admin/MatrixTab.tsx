import { useMemo, useState } from 'react'
import { api } from '../../api'
import { categoryMeta } from '../../permissions'
import type { AdminUser, PermissionCatalogEntry, RoleEntry, UserPermissionsDetail } from '../../types'

export function MatrixTab(props: {
  roles: RoleEntry[]
  catalog: PermissionCatalogEntry[]
  users: AdminUser[]
  details: Record<number, UserPermissionsDetail>
  canAssignRole: boolean
  canUpdateUser: boolean
  onReload: () => void
  notify: (msg: string, kind?: 'success' | 'error' | 'info') => void
}) {
  const { roles, catalog, users, details, canAssignRole, canUpdateUser, onReload, notify } = props
  const [userQ, setUserQ] = useState('')
  const [permQ, setPermQ] = useState('')
  const [showCats, setShowCats] = useState<string[]>([])

  const roleSets = useMemo(() => new Map(roles.map((r) => [r.role, new Set(r.permissions)])), [roles])

  const visibleCatalog = useMemo(() => {
    const query = permQ.trim().toLowerCase()
    return catalog.filter((c) => {
      if (showCats.length > 0 && !showCats.includes(c.category)) return false
      if (!query) return true
      return (c.key + ' ' + c.label).toLowerCase().includes(query)
    })
  }, [catalog, permQ, showCats])

  const visibleUsers = useMemo(() => {
    const query = userQ.trim().toLowerCase()
    if (!query) return users
    return users.filter((u) =>
      (u.username + ' ' + u.displayName + ' ' + u.role).toLowerCase().includes(query),
    )
  }, [users, userQ])

  const categories = useMemo(() => [...new Set(catalog.map((c) => c.category))].sort(), [catalog])

  const toggleCat = (c: string) => setShowCats((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c]))

  const changeRole = async (u: AdminUser, role: string) => {
    if (role === u.role) return
    try {
      await api.adminUpdateUser(u.id, { role })
      notify(`Rolle von ${u.username} geändert zu ${role}`, 'success')
      onReload()
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Rolle konnte nicht geändert werden', 'error')
      onReload()
    }
  }

  return (
    <>
      <div className="card" style={{ marginBottom: 12 }}>
        <h3 style={{ marginTop: 0 }}>Rolle → Berechtigungen (Übersicht)</h3>
        <div className="acc-toolbar">
          <input
            type="search"
            aria-label="Matrix-Berechtigungen filtern"
            placeholder="Berechtigungen filtern …"
            value={permQ}
            onChange={(e) => setPermQ(e.target.value)}
          />
        </div>
        <div className="acc-chips" style={{ marginBottom: 8 }}>
          {categories.map((c) => (
            <button
              key={c}
              className="secondary"
              style={{
                minHeight: 30,
                padding: '3px 10px',
                fontSize: 12,
                background: showCats.includes(c) ? 'var(--primary-soft)' : undefined,
              }}
              aria-pressed={showCats.includes(c)}
              onClick={() => toggleCat(c)}
            >
              {categoryMeta(c).label}
            </button>
          ))}
          {showCats.length > 0 && (
            <button
              className="secondary"
              style={{ minHeight: 30, padding: '3px 10px', fontSize: 12 }}
              onClick={() => setShowCats([])}
            >
              Zurücksetzen
            </button>
          )}
        </div>
        <div className="table-scroll">
          <table className="acc-matrix" aria-label="Rollen-Berechtigungs-Matrix">
            <thead>
              <tr>
                <th>Berechtigung ({visibleCatalog.length})</th>
                {roles.map((r) => (
                  <th key={r.role}>
                    {r.role}
                    <div className="acc-muted">{r.permissionCount}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visibleCatalog.map((c) => (
                <tr key={c.key}>
                  <td title={c.description}>
                    {c.key}
                    <div className="acc-muted">
                      {c.label}
                      {c.dangerous ? ' · sensibel' : ''}
                    </div>
                  </td>
                  {roles.map((r) => {
                    const yes = roleSets.get(r.role)?.has(c.key) ?? false
                    return (
                      <td key={r.role} className={yes ? 'acc-cell-yes' : 'acc-cell-no'}>
                        {yes ? '✓' : '–'}
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="acc-why">
          Schreibgeschützte Matrix aus den Backend-Rollen-Standards. Individuelle Overrides sind in
          Benutzertabellen markiert.
        </p>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Benutzer → Rollen (Zuordnung)</h3>
        <div className="acc-toolbar">
          <input
            type="search"
            aria-label="Zuordnungs-Benutzer filtern"
            placeholder="Benutzer filtern …"
            value={userQ}
            onChange={(e) => setUserQ(e.target.value)}
          />
          <span className="acc-muted">
            {visibleUsers.length} Benutzer · Rollenänderungen wirken organisationsweit und werden auditiert
          </span>
        </div>
        <div className="table-scroll">
          <table aria-label="Benutzer-Rollen-Zuordnung">
            <thead>
              <tr>
                <th>Benutzer</th>
                <th>Aktuelle Rolle</th>
                <th>Effektiv</th>
                <th>Overrides</th>
                <th>Status</th>
                {(canAssignRole || canUpdateUser) && <th>Ändern</th>}
              </tr>
            </thead>
            <tbody>
              {visibleUsers.map((u) => {
                const d = details[u.id]
                return (
                  <tr key={u.id}>
                    <td>
                      <b>{u.displayName}</b>
                      <div className="acc-muted">{u.username}</div>
                    </td>
                    <td>
                      <span className="badge approved">{u.role}</span>
                    </td>
                    <td>
                      {u.permissionCount}
                      {d ? (
                        <span className="acc-muted"> ✓ exakt</span>
                      ) : (
                        <span className="acc-muted"> (rollenbasiert)</span>
                      )}
                    </td>
                    <td>
                      {u.customOverrideCount > 0 ? (
                        <span className="acc-chip-warn acc-chip">+{u.customOverrideCount}</span>
                      ) : (
                        '–'
                      )}
                    </td>
                    <td>
                      <span className={u.enabled ? 'badge approved' : 'badge'}>
                        {u.enabled ? 'Aktiv' : 'Deaktiviert'}
                      </span>
                    </td>
                    {(canAssignRole || canUpdateUser) && (
                      <td>
                        {canAssignRole ? (
                          <select
                            aria-label={`Rolle ändern für ${u.username}`}
                            value={u.role}
                            onChange={(e) => void changeRole(u, e.target.value)}
                          >
                            <option value="ADMIN">Admin</option>
                            <option value="THERAPIST">Therapeut</option>
                            <option value="MITARBEITER">Mitarbeiter</option>
                          </select>
                        ) : (
                          '–'
                        )}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

/* ============================== EFFECTIVE ============================== */
