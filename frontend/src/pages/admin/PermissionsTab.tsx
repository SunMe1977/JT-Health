import { useMemo, useState } from 'react'
import { categoryMeta } from '../../permissions'
import { EmptyState } from '../../ui'
import type { AdminUser, PermissionCatalogEntry, Role } from '../../types'

import { Risk, riskOf, riskText, moduleLabel } from './shared'
import { RiskBadge } from './RiskBadge'
export function PermissionsTab(props: {
  catalog: PermissionCatalogEntry[]
  rolesForPermission: Map<string, Role[]>
  usersForPermission: Map<string, { user: AdminUser; via: string; exact: boolean }[]>
  detailsLoaded: number
  totalUsers: number
  preloadBusy: boolean
  onPreload: () => void
}) {
  const {
    catalog,
    rolesForPermission,
    usersForPermission,
    detailsLoaded,
    totalUsers,
    preloadBusy,
    onPreload,
  } = props
  const [q, setQ] = useState('')
  const [cat, setCat] = useState('ALL')
  const [risk, setRisk] = useState<'ALL' | Risk>('ALL')
  const [grantedOnly, setGrantedOnly] = useState<'ALL' | 'GRANTED' | 'UNUSED'>('ALL')

  const categories = useMemo(() => [...new Set(catalog.map((c) => c.category))].sort(), [catalog])

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase()
    return catalog.filter((c) => {
      if (cat !== 'ALL' && c.category !== cat) return false
      if (risk !== 'ALL' && riskOf(c) !== risk) return false
      const holders = usersForPermission.get(c.key) ?? []
      if (grantedOnly === 'GRANTED' && holders.length === 0) return false
      if (grantedOnly === 'UNUSED' && holders.length > 0) return false
      if (!query) return true
      return (c.key + ' ' + c.label + ' ' + c.description + ' ' + c.categoryLabel)
        .toLowerCase()
        .includes(query)
    })
  }, [catalog, q, cat, risk, grantedOnly, usersForPermission])

  return (
    <>
      <div className="acc-toolbar" role="search">
        <input
          type="search"
          aria-label="Berechtigungen suchen"
          placeholder="Berechtigungen suchen — Schlüssel, Label, Beschreibung …"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select aria-label="Nach Kategorie filtern" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="ALL">Alle Kategorien</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {categoryMeta(c).label}
            </option>
          ))}
        </select>
        <select
          aria-label="Nach Risiko filtern"
          value={risk}
          onChange={(e) => setRisk(e.target.value as typeof risk)}
        >
          <option value="ALL">Alle Risikostufen</option>
          <option value="HIGH">Hohe Sensibilität</option>
          <option value="MEDIUM">Mittel</option>
          <option value="LOW">Niedrig</option>
        </select>
        <select
          aria-label="Nach Verwendung filtern"
          value={grantedOnly}
          onChange={(e) => setGrantedOnly(e.target.value as typeof grantedOnly)}
        >
          <option value="ALL">Vergeben + ungenutzt</option>
          <option value="GRANTED">Nur vergebene</option>
          <option value="UNUSED">Nur ungenutzte</option>
        </select>
      </div>
      <p className="acc-muted">
        {filtered.length} / {catalog.length} Berechtigungen · Benutzerlisten sind{' '}
        {detailsLoaded >= totalUsers && totalUsers > 0
          ? 'exakt (alle Zugangsdetails geladen)'
          : `teilweise geschätzt (${detailsLoaded}/${totalUsers} Zugangsdetails geladen)`}{' '}
        {detailsLoaded < totalUsers && (
          <button
            className="secondary"
            style={{ minHeight: 32, padding: '4px 12px' }}
            disabled={preloadBusy}
            onClick={onPreload}
          >
            {preloadBusy ? 'Wird geladen …' : 'Exakte Benutzerlisten laden'}
          </button>
        )}
      </p>
      {filtered.map((c) => {
        const r = riskOf(c)
        const roleList = rolesForPermission.get(c.key) ?? []
        const holders = usersForPermission.get(c.key) ?? []
        const exact = holders.length === 0 || holders.every((h) => h.exact)
        return (
          <details key={c.key} className="acc-expand">
            <summary>
              <span
                aria-hidden="true"
                style={{ color: holders.length ? 'var(--success)' : 'var(--muted)', fontWeight: 700 }}
              >
                {holders.length ? '✓' : '○'}
              </span>
              <b>{c.label}</b>
              <span className="acc-muted">{c.key}</span>
              <RiskBadge risk={r} />
              <span className="acc-chip">{categoryMeta(c.category).label}</span>
              <span className="acc-muted" style={{ marginLeft: 'auto' }}>
                {roleList.length} Rollen · {holders.length} Benutzer ▸
              </span>
            </summary>
            <div className="acc-expand-body">
              <p style={{ margin: '8px 0 4px' }}>{c.description}</p>
              <p className="acc-why">
                Sensibilität: {riskText(r)}.{' '}
                {c.dangerous &&
                  'Gewähren oder Entziehen erfordert zusätzlich USER_ROLE_ASSIGN und wird immer auditiert.'}
              </p>
              <div className="acc-grid-2">
                <div>
                  <b style={{ fontSize: 13 }}>Rollen mit dieser Berechtigung ({roleList.length})</b>
                  {roleList.length === 0 ? (
                    <p className="acc-muted">
                      Keine Rolle enthält diese standardmäßig — sie kann nur über individuellen Override
                      entstehen.{' '}
                      {c.key.startsWith('DOCUMENT_UPDATE') ||
                      c.key.startsWith('NOTE_UPDATE') ||
                      c.key.startsWith('APPOINTMENT_') ||
                      c.key.startsWith('DOCUMENT_DELETE') ||
                      c.key.startsWith('NOTE_DELETE') ||
                      c.key === 'ACTIVITY_READ_ORGANISATION'
                        ? 'Reserviert: derzeit nutzt kein Endpunkt sie.'
                        : ''}
                    </p>
                  ) : (
                    <div className="acc-chips" style={{ marginTop: 4 }}>
                      {roleList.map((rl) => (
                        <span key={rl} className="acc-chip">
                          {rl}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div>
                  <b style={{ fontSize: 13 }}>
                    Benutzer mit dieser Berechtigung ({holders.length}){!exact && ' — geschätzt'}
                  </b>
                  {holders.length === 0 ? (
                    <p className="acc-muted">Niemand erhält derzeit diese Berechtigung.</p>
                  ) : (
                    <ul style={{ margin: '4px 0 0', paddingLeft: 18, fontSize: 13 }}>
                      {holders.slice(0, 12).map((h) => (
                        <li key={h.user.id}>
                          {h.user.displayName}{' '}
                          <span className="acc-muted">
                            ({h.user.username} · {h.via})
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {holders.length > 12 && <p className="acc-muted">+ {holders.length - 12} weitere.</p>}
                </div>
              </div>
              <p className="acc-why">
                Modul: {moduleLabel(c.category)} · Kategorie: {c.categoryLabel}
              </p>
            </div>
          </details>
        )
      })}
      {filtered.length === 0 && (
        <EmptyState title="Keine Treffer" hint="Suche oder Filter anpassen." icon="shield" />
      )}
    </>
  )
}
