import { useMemo, useState } from 'react'
import { groupByCategory, sourceInfo } from '../../permissions'
import { Icon, Skeleton } from '../../ui'
import type { AdminUser, UserPermissionsDetail } from '../../types'

import { whyText } from './shared'
import { RiskBadge } from './RiskBadge'
export function UserEffectiveAccess({
  user,
  detail,
  loading,
  compact,
}: {
  user: AdminUser
  detail: UserPermissionsDetail | null
  loading: boolean
  compact: boolean
}) {
  const [q, setQ] = useState('')
  const [show, setShow] = useState<'ALL' | 'GRANTED' | 'DENIED'>('ALL')

  const entries = useMemo(() => {
    if (!detail) return []
    const query = q.trim().toLowerCase()
    return detail.permissions.filter((p) => {
      if (show === 'GRANTED' && !p.effective) return false
      if (show === 'DENIED' && p.effective) return false
      if (!query) return true
      return (p.key + ' ' + p.label + ' ' + p.description).toLowerCase().includes(query)
    })
  }, [detail, q, show])

  const groups = useMemo(() => groupByCategory(entries), [entries])

  if (loading) return <Skeleton lines={4} label={`Loading access for ${user.username}`} />
  if (!detail)
    return (
      <p className="acc-muted">
        Zum Laden der Effektiver-Zugang-Ansicht öffnen (Rolle + Overrides + Begründungen).
      </p>
    )

  const granted = detail.permissions.filter((p) => p.effective).length
  const denied = detail.permissions.length - granted
  const overrides = detail.permissions.filter((p) => p.override != null).length

  return (
    <div>
      <div className="acc-chips" style={{ marginBottom: 8 }}>
        <span className="acc-chip">{granted} Zugang</span>
        <span className="acc-chip-neutral acc-chip">{denied} kein Zugang</span>
        {overrides > 0 ? (
          <span className="acc-chip-warn acc-chip">
            {overrides} weichen von der Rolle {detail.role} ab
          </span>
        ) : (
          <span className="acc-chip">entspricht exakt der Rolle {detail.role}</span>
        )}
        {!detail.enabled && (
          <span className="acc-chip-danger acc-chip">Konto deaktiviert — keinerlei Zugriff</span>
        )}
      </div>
      {!compact && (
        <div className="acc-toolbar">
          <input
            type="search"
            aria-label={`Zugang von ${user.username} suchen`}
            placeholder="Diesen Zugang suchen — z.B. Patient, AI, Audit …"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select
            aria-label="Gewährt oder entzogen"
            value={show}
            onChange={(e) => setShow(e.target.value as typeof show)}
          >
            <option value="ALL">Gewährt + entzogen</option>
            <option value="GRANTED">Nur: Zugang</option>
            <option value="DENIED">Nur: kein Zugang</option>
          </select>
        </div>
      )}
      {groups.map((g) => {
        const gGranted = g.entries.filter((e) => e.effective).length
        return (
          <details key={g.meta.key} className="acc-expand" open={gGranted > 0 && groups.length <= 4}>
            <summary>
              <Icon name={g.meta.icon} size={15} /> {g.meta.label}
              <span className="acc-muted">
                {gGranted} / {g.total} zugänglich
              </span>
              <span className="acc-bar" style={{ flex: 1, maxWidth: 220 }}>
                <span style={{ width: `${g.total ? Math.round((gGranted / g.total) * 100) : 0}%` }} />
              </span>
            </summary>
            <div className="acc-expand-body">
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {g.entries.map((p) => {
                  const info = sourceInfo(p.source)
                  return (
                    <li
                      key={p.key}
                      style={{
                        display: 'flex',
                        gap: 10,
                        padding: '7px 0',
                        borderTop: '1px solid var(--border)',
                        alignItems: 'flex-start',
                      }}
                    >
                      <span
                        aria-hidden="true"
                        style={{
                          minWidth: 22,
                          fontWeight: 700,
                          color: p.effective ? 'var(--success)' : 'var(--muted)',
                        }}
                      >
                        {p.effective ? '✓' : '✕'}
                      </span>
                      <div style={{ flex: 1 }}>
                        <div>
                          {p.effective ? 'Darf: ' : 'Darf nicht: '}
                          {p.label} {p.dangerous && <RiskBadge risk="HIGH" />}
                        </div>
                        <div className="acc-why">
                          {p.key} — {whyText(p)}.
                        </div>
                      </div>
                      <span className={p.effective ? 'badge approved' : 'badge'}>{info.badge}</span>
                    </li>
                  )
                })}
              </ul>
            </div>
          </details>
        )
      })}
      {groups.length === 0 && <p className="acc-muted">Keine Berechtigungen für diesen Filter.</p>}
    </div>
  )
}

/* ============================== ROLES ============================== */
