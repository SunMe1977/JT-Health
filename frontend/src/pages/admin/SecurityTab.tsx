import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../ui'
import type {
  AdminUser,
  PermissionCatalogEntry,
  PermissionsOverview,
  RoleEntry,
  UserPermissionsDetail,
} from '../../types'

import { RiskBadge } from './RiskBadge'
export function SecurityTab({
  users,
  roles,
  catalog,
  details,
  overview,
}: {
  users: AdminUser[]
  roles: RoleEntry[]
  catalog: PermissionCatalogEntry[]
  details: Record<number, UserPermissionsDetail>
  overview: PermissionsOverview | null
}) {
  const admins = users.filter((u) => u.role === 'ADMIN')
  const activeAdmins = admins.filter((u) => u.enabled)
  const disabled = users.filter((u) => !u.enabled)
  const withOverrides = users.filter((u) => u.customOverrideCount > 0)
  const dangerousKeys = new Set(catalog.filter((c) => c.dangerous).map((c) => c.key))
  const roleSets = useMemo(() => new Map(roles.map((r) => [r.role, new Set(r.permissions)])), [roles])

  const dangerousHolders = useMemo(() => {
    const rows: { key: string; holders: string[] }[] = []
    for (const key of dangerousKeys) {
      const holders: string[] = []
      for (const u of users) {
        const d = details[u.id]
        const effective = d
          ? d.permissions.find((p) => p.key === key)?.effective
          : roleSets.get(u.role)?.has(key)
        if (effective && u.enabled) holders.push(`${u.displayName} (${u.username})`)
      }
      rows.push({ key, holders })
    }
    return rows.sort((a, b) => b.holders.length - a.holders.length)
  }, [dangerousKeys, users, details, roleSets])

  return (
    <>
      <div className="acc-kpis">
        <div className="acc-kpi">
          <h3>
            <Icon name="shield" size={14} /> Aktive Admins
          </h3>
          <div className="acc-kpi-value">{activeAdmins.length}</div>
          <div className="acc-kpi-sub">{admins.length - activeAdmins.length} deaktivierte Admin-Konten</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="x" size={14} /> Deaktivierte Konten
          </h3>
          <div className="acc-kpi-value">{disabled.length}</div>
          <div className="acc-kpi-sub">keine Anmeldung möglich</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="edit" size={14} /> Individuelle Overrides
          </h3>
          <div className="acc-kpi-value">{overview?.customOverrides ?? 0}</div>
          <div className="acc-kpi-sub">{withOverrides.length} Benutzer weichen ab</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="audit" size={14} /> Sensible Berechtigungen
          </h3>
          <div className="acc-kpi-value">{dangerousKeys.size}</div>
          <div className="acc-kpi-sub">erfordern USER_ROLE_ASSIGN</div>
        </div>
      </div>

      {activeAdmins.length <= 1 && (
        <div className="error" role="alert" style={{ marginBottom: 12 }}>
          Nur {activeAdmins.length} aktive Admin{activeAdmins.length === 1 ? '' : 's'} — der letzte aktive
          Admin ist geschützt: Seine Verwaltungsrechte können nicht alle auf einmal entzogen werden.
        </div>
      )}

      <div className="acc-grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Wer hält sensiblen Zugriff (aktive Benutzer)</h3>
          {dangerousHolders.map((row) => (
            <details key={row.key} className="acc-expand">
              <summary>
                <RiskBadge risk="HIGH" /> <b>{row.key}</b>{' '}
                <span className="acc-muted">{row.holders.length} Inhaber ▸</span>
              </summary>
              <div className="acc-expand-body">
                {row.holders.length === 0 && <p className="acc-muted">Niemand hält dies derzeit.</p>}
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
                  {row.holders.map((h) => (
                    <li key={h}>{h}</li>
                  ))}
                </ul>
                <p className="acc-why">{catalog.find((c) => c.key === row.key)?.description ?? ''}</p>
              </div>
            </details>
          ))}
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Schutzmechanismen (immer aktiv, serverseitig)</h3>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
            <li>
              <b>Letzter-Admin-Schutz</b> — der letzte aktive ADMIN kann nicht alle von USER_READ /
              USER_UPDATE / USER_ROLE_ASSIGN verlieren.
            </li>
            <li>
              <b>Keine Selbständerung eigener Rechte</b> — Admins können ihre eigenen Overrides nicht ändern
              (400).
            </li>
            <li>
              <b>Sensible Vergaben brauchen USER_ROLE_ASSIGN</b> — sonst 403, auch mit USER_UPDATE.
            </li>
            <li>
              <b>Mandantentrennung</b> — fremde Benutzer-IDs liefern 404, niemals Daten.
            </li>
            <li>
              <b>Lückenloser Audit-Trail</b> — jede Gewährung, jeder Entzug, Rollenwechsel, jede Aktivierung
              und jeder Passwort-Reset wird mit Akteur und Zeitstempel protokolliert.
            </li>
            <li>
              <b>Deaktivierte Konten</b> — {disabled.length} derzeit deaktiviert (
              {disabled
                .slice(0, 5)
                .map((u) => u.username)
                .join(', ') || 'keine'}
              ).
            </li>
          </ul>
          <h3>Benutzer mit Rollenabweichung ({withOverrides.length})</h3>
          {withOverrides.length === 0 && (
            <p className="acc-muted">Alle Benutzer entsprechen derzeit ihren Rollen-Standards.</p>
          )}
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
            {withOverrides.slice(0, 10).map((u) => (
              <li key={u.id}>
                {u.displayName}{' '}
                <span className="acc-muted">
                  ({u.username} · {u.role} · +{u.customOverrideCount})
                </span>{' '}
                <Link className="link-btn" to={`/admin/users/${u.id}/permissions`}>
                  Prüfen →
                </Link>
              </li>
            ))}
          </ul>
          {withOverrides.length > 10 && <p className="acc-muted">+ {withOverrides.length - 10} weitere.</p>}
        </div>
      </div>
    </>
  )
}

/* ---------- contact type (kept for admin update payloads) ---------- */
