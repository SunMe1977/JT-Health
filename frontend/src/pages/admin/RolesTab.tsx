import { useMemo, useState } from 'react'
import { roleLabel } from '../../api'
import { groupByCategory } from '../../permissions'
import { Icon } from '../../ui'
import type { AdminUser, PermissionCatalogEntry, RoleEntry } from '../../types'

export function RolesTab({
  roles,
  catalog,
  users,
}: {
  roles: RoleEntry[]
  catalog: PermissionCatalogEntry[]
  users: AdminUser[]
}) {
  const [q, setQ] = useState('')
  const catalogByKey = useMemo(() => new Map(catalog.map((c) => [c.key, c])), [catalog])

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase()
    if (!query) return roles
    return roles.filter(
      (r) =>
        r.role.toLowerCase().includes(query) ||
        r.permissions.some((p) => {
          const c = catalogByKey.get(p)
          return (
            p.toLowerCase().includes(query) ||
            (c && (c.label + ' ' + c.description).toLowerCase().includes(query))
          )
        }),
    )
  }, [roles, q, catalogByKey])

  if (roles.length === 0) return <p className="acc-muted">Rollen werden geladen …</p>

  return (
    <>
      <div className="acc-toolbar">
        <input
          type="search"
          aria-label="Rollen suchen"
          placeholder="Rollen oder ihre Berechtigungen suchen …"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <span className="acc-muted">
          Rollen-Standards sind schreibgeschützt — individuelle Abweichungen stehen unter „Rechte verwalten“.
        </span>
      </div>
      <div className="acc-grid-2">
        {filtered.map((r) => {
          const granted = new Set(r.permissions)
          const members = users.filter((u) => u.role === r.role)
          const groups = groupByCategory(
            catalog.map((c) => ({ key: c.key, category: c.category, effective: granted.has(c.key) })),
          )
          const modules = groups.filter((g) => g.enabled > 0)
          return (
            <div key={r.role} className="card">
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <Icon name="shield" size={16} /> <b style={{ fontSize: 17 }}>{roleLabel(r.role)}</b>
                <span className="acc-muted">{r.role}</span>
                <span className="acc-chip">{r.permissionCount} Berechtigungen</span>
                <span className="acc-chip-neutral acc-chip">{members.length} Benutzer</span>
              </div>
              <p className="acc-muted">
                {r.role === 'ADMIN' &&
                  'Volle Administration außer dem persönlichen Aktivitätsfeed. Verwaltet Benutzer, KI, Audit und System.'}
                {r.role === 'THERAPIST' &&
                  'Klinische Tagesarbeit: Patienten, Dokumentation, Notizen, Termine, Kommunikation, eigene Aktivitäten.'}
                {r.role === 'MITARBEITER' &&
                  'Assistierende Arbeit: Lesezugriff plus Termine und eigene Aktivitäten. Keine klinische Erstellung, keine KI, keine Administration.'}
              </p>
              <div>
                <b style={{ fontSize: 13 }}>Betroffene Module</b>
                <div className="acc-chips" style={{ margin: '6px 0 10px' }}>
                  {modules.length === 0 && <span className="acc-muted">Kein Modulzugriff.</span>}
                  {modules.map((g) => (
                    <span
                      key={g.meta.key}
                      className="acc-chip"
                      title={`${g.enabled} von ${g.total} Berechtigungen`}
                    >
                      {g.meta.label}: {g.enabled}/{g.total}
                    </span>
                  ))}
                </div>
              </div>
              <details className="acc-expand">
                <summary>Zugewiesene Berechtigungen ({r.permissionCount}) ▸</summary>
                <div className="acc-expand-body">
                  {groups.map((g) => (
                    <div key={g.meta.key} style={{ marginBottom: 8 }}>
                      <b style={{ fontSize: 13 }}>
                        {g.meta.label}{' '}
                        <span className="acc-muted">
                          ({g.enabled}/{g.total})
                        </span>
                      </b>
                      <div className="acc-chips" style={{ marginTop: 4 }}>
                        {g.entries.map((e) => (
                          <span
                            key={e.key}
                            className={e.effective ? 'acc-chip' : 'acc-chip-neutral acc-chip'}
                            title={catalogByKey.get(e.key)?.description ?? e.key}
                          >
                            {e.effective ? '✓ ' : '✕ '}
                            {e.key}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                  <p className="acc-why">
                    Keine Vererbung in diesem Modell: Eine Rolle gewährt genau diese Menge. „Vererbt“ bedeutet
                    anderswo „kommt aus der Rolle“.
                  </p>
                </div>
              </details>
              <div>
                <b style={{ fontSize: 13 }}>Benutzer mit dieser Rolle ({members.length})</b>
                {members.length === 0 && <p className="acc-muted">Keine Benutzer zugewiesen.</p>}
                <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 13.5 }}>
                  {members.slice(0, 8).map((m) => (
                    <li key={m.id}>
                      {m.displayName}{' '}
                      <span className="acc-muted">
                        ({m.username}
                        {m.enabled ? '' : ' · deaktiviert'}
                        {m.customOverrideCount > 0 ? ` · +${m.customOverrideCount} individuell` : ''})
                      </span>
                    </li>
                  ))}
                </ul>
                {members.length > 8 && (
                  <p className="acc-muted">+ {members.length - 8} weitere — siehe Reiter Benutzer.</p>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </>
  )
}

/* ============================== PERMISSIONS ============================== */
