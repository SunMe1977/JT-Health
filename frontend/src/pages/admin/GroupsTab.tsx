import { useMemo, useState } from 'react'
import { categoryMeta } from '../../permissions'
import { Icon } from '../../ui'
import type { PermissionCatalogEntry, RoleEntry } from '../../types'

import { riskOf, moduleLabel } from './shared'
import { RiskBadge } from './RiskBadge'
export function GroupsTab({ catalog, roles }: { catalog: PermissionCatalogEntry[]; roles: RoleEntry[] }) {
  const [q, setQ] = useState('')
  const groups = useMemo(() => {
    const byCat = new Map<string, PermissionCatalogEntry[]>()
    for (const c of catalog) {
      const list = byCat.get(c.category) ?? []
      list.push(c)
      byCat.set(c.category, list)
    }
    const query = q.trim().toLowerCase()
    return [...byCat.entries()]
      .map(([key, list]) => ({
        meta: categoryMeta(key),
        entries: [...list].sort((a, b) => a.key.localeCompare(b.key)),
      }))
      .sort((a, b) => a.meta.order - b.meta.order)
      .filter(
        (g) =>
          !query ||
          (g.meta.label + ' ' + g.entries.map((e) => e.key + ' ' + e.label).join(' '))
            .toLowerCase()
            .includes(query),
      )
  }, [catalog, q])

  const roleSets = useMemo(() => new Map(roles.map((r) => [r.role, new Set(r.permissions)])), [roles])

  return (
    <>
      <div className="acc-toolbar">
        <input
          type="search"
          aria-label="Berechtigungsgruppen suchen"
          placeholder="Gruppen suchen — z.B. AI, Patienten, Audit …"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <span className="acc-muted">
          {groups.length} Gruppen · Kategorien sind die feste Gruppierung des Backend-Katalogs
        </span>
      </div>
      <div className="acc-grid-2">
        {groups.map((g) => {
          const high = g.entries.filter((e) => e.dangerous).length
          return (
            <details key={g.meta.key} className="acc-expand" open={groups.length <= 3}>
              <summary>
                <Icon name={g.meta.icon} size={15} /> {g.meta.label}
                <span className="acc-muted">{g.entries.length} Berechtigungen</span>
                {high > 0 && <span className="acc-chip-danger acc-chip">{high} hochsensibel</span>}
              </summary>
              <div className="acc-expand-body">
                <table className="acc-matrix" aria-label={`${g.meta.label}-Abdeckung pro Rolle`}>
                  <thead>
                    <tr>
                      <th>Berechtigung</th>
                      {roles.map((r) => (
                        <th key={r.role}>{r.role}</th>
                      ))}
                      <th>Risiko</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.entries.map((e) => (
                      <tr key={e.key}>
                        <td title={e.description}>
                          {e.label} <div className="acc-muted">{e.key}</div>
                        </td>
                        {roles.map((r) => {
                          const yes = roleSets.get(r.role)?.has(e.key) ?? false
                          return (
                            <td key={r.role} className={yes ? 'acc-cell-yes' : 'acc-cell-no'}>
                              {yes ? '✓' : '–'}
                            </td>
                          )
                        })}
                        <td>
                          <RiskBadge risk={riskOf(e)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="acc-why">
                  Modul: {moduleLabel(g.meta.key)} — steuert {g.meta.label.toLowerCase()}-Oberflächen und
                  Endpunkte.
                </p>
              </div>
            </details>
          )
        })}
      </div>
    </>
  )
}

/* ============================== MATRIX ============================== */
