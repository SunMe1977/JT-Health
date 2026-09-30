import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Avatar, EmptyState } from '../../ui'
import type { AdminUser, UserPermissionsDetail } from '../../types'

import { whyText } from './shared'
import { UserEffectiveAccess } from './UserEffectiveAccess'
export function EffectiveTab({
  users,
  details,
  detailsLoading,
  onExpand,
}: {
  users: AdminUser[]
  details: Record<number, UserPermissionsDetail>
  detailsLoading: Record<number, boolean>
  onExpand: (id: number) => void
}) {
  const [selected, setSelected] = useState<number | null>(users[0]?.id ?? null)
  const [compareId, setCompareId] = useState<number | ''>('')
  const current = users.find((u) => u.id === selected) ?? null
  const compareUser = users.find((u) => u.id === compareId) ?? null
  const detail = selected != null ? details[selected] : null
  const compareDetail = compareId !== '' ? details[compareId as number] : null

  useEffect(() => {
    if (selected != null && !details[selected] && !detailsLoading[selected]) void onExpand(selected)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected])
  useEffect(() => {
    if (compareId !== '' && !details[compareId as number] && !detailsLoading[compareId as number])
      void onExpand(compareId as number)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compareId])

  const comparison = useMemo(() => {
    if (!detail || !compareDetail || !current || !compareUser) return []
    const b = new Map(compareDetail.permissions.map((p) => [p.key, p.effective]))
    return detail.permissions.filter((p) => p.effective !== b.get(p.key))
  }, [detail, compareDetail, current, compareUser])

  return (
    <>
      <div className="acc-toolbar">
        <label>
          Benutzer prüfen:{' '}
          <select
            aria-label="Benutzer prüfen"
            value={selected ?? ''}
            onChange={(e) => setSelected(Number(e.target.value))}
          >
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.displayName} ({u.username} · {u.role})
              </option>
            ))}
          </select>
        </label>
        <label>
          Vergleichen mit:{' '}
          <select
            aria-label="Mit Benutzer vergleichen"
            value={compareId}
            onChange={(e) => setCompareId(e.target.value === '' ? '' : Number(e.target.value))}
          >
            <option value="">— keine —</option>
            {users
              .filter((u) => u.id !== selected)
              .map((u) => (
                <option key={u.id} value={u.id}>
                  {u.displayName} ({u.role})
                </option>
              ))}
          </select>
        </label>
      </div>
      {!current && <EmptyState title="Keine Benutzer" hint="Keine Benutzer verfügbar." icon="users" />}
      {current && (
        <>
          {compareDetail && compareUser && (
            <div className="card" style={{ marginBottom: 12 }}>
              <b>
                Unterschied: {current.displayName} vs. {compareUser.displayName} ({comparison.length})
              </b>
              {comparison.length === 0 && (
                <p className="acc-muted">Beide Benutzer haben identischen effektiven Zugang.</p>
              )}
              {comparison.length > 0 && (
                <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 13.5 }}>
                  {comparison.slice(0, 20).map((p) => (
                    <li key={p.key}>
                      {p.key}: {current.displayName} {p.effective ? '✓' : '✕'} · {compareUser.displayName}{' '}
                      {p.effective ? '✕' : '✓'} <span className="acc-muted">({whyText(p)})</span>
                    </li>
                  ))}
                </ul>
              )}
              {comparison.length > 20 && (
                <p className="acc-muted">+ {comparison.length - 20} weitere Unterschiede.</p>
              )}
            </div>
          )}
          <div className="card">
            <div
              style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}
            >
              <Avatar name={current.displayName} size={36} />
              <div>
                <b style={{ fontSize: 16 }}>{current.displayName}</b>
                <div className="acc-muted">
                  {current.username} · {current.organisation} · Rolle {current.role}
                </div>
              </div>
              <span style={{ marginLeft: 'auto' }}>
                <Link className="link-btn" to={`/admin/users/${current.id}/permissions`}>
                  Rechte verwalten →
                </Link>
              </span>
            </div>
            <UserEffectiveAccess
              user={current}
              detail={detail ?? null}
              loading={!!(selected != null && detailsLoading[selected])}
              compact={false}
            />
          </div>
        </>
      )}
    </>
  )
}

/* ============================== AUDIT ============================== */
