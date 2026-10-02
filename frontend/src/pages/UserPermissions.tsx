import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import {
  diffChanges,
  draftFromDetail,
  effectiveOf,
  filterPermissions,
  groupByCategory,
  sourceInfo,
} from '../permissions'
import { hasPermission } from '../rolePermissions'
import { Avatar, Icon, Modal, ConfirmDialog, useToast } from '../ui'
import type { PermissionDetailEntry, UserPermissionsDetail } from '../types'

/**
 * User Permissions Detail View (`/admin/users/:id/permissions`).
 *
 * NUR UX — jede Änderung prüft das Backend erneut (USER_UPDATE, sensible
 * Rechte zusätzlich USER_ROLE_ASSIGN, Cross-Tenant → 404, Self-Edit → 400).
 */
export default function UserPermissions() {
  const { id } = useParams()
  const userId = Number(id)
  const { user } = useAuth()
  const { notify } = useToast()

  const canEdit = hasPermission(user, 'USER_UPDATE')

  const [detail, setDetail] = useState<UserPermissionsDetail | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<'effective' | 'compare'>('effective')
  const [search, setSearch] = useState('')
  const [editMode, setEditMode] = useState(false)
  const [draft, setDraft] = useState<Record<string, boolean>>({})
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [bulk, setBulk] = useState<{ category: string; enable: boolean; count: number } | null>(null)
  const [dangerous, setDangerous] = useState<{ key: string; to: boolean } | null>(null)
  const [review, setReview] = useState(false)
  const [confirmLeave, setConfirmLeave] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    setLoading(true)
    setLoadError(null)
    api
      .adminUserPermissions(userId)
      .then((d) => {
        setDetail(d)
        setDraft(draftFromDetail(d.permissions))
        setEditMode(false)
        setReview(false)
      })
      .catch((e: unknown) => setLoadError(e instanceof Error ? e.message : 'Laden fehlgeschlagen'))
      .finally(() => setLoading(false))
  }, [userId])

  const changes = useMemo(
    () => (detail ? diffChanges(detail.permissions, draft) : { added: [], removed: [] }),
    [detail, draft],
  )
  const dirtyCount = changes.added.length + changes.removed.length

  useEffect(() => {
    if (dirtyCount === 0) return
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [dirtyCount])

  const filtered = useMemo(
    () => (detail ? filterPermissions(detail.permissions, search) : []),
    [detail, search],
  )
  const groups = useMemo(() => groupByCategory(filtered), [filtered])
  const effective = useMemo(
    () => (detail ? effectiveOf(detail.permissions, draft) : new Map<string, boolean>()),
    [detail, draft],
  )

  if (loading) return <p className="muted">Berechtigungen werden geladen …</p>
  if (loadError || !detail) {
    return (
      <>
        <Link to="/admin/users" className="secondary">
          ← Zurück zu Benutzern
        </Link>
        <div className="error" style={{ marginTop: 12 }}>
          {loadError ?? 'Benutzer nicht gefunden'}
        </div>
      </>
    )
  }

  const roleCount = detail.permissions.filter((p) => p.roleGranted).length
  const overrideCount = Object.keys(draftFromDetail(detail.permissions)).length
  const effectiveCount = detail.permissions.filter((p) =>
    editMode ? (effective.get(p.key) ?? p.roleGranted) : p.effective,
  ).length

  const applyToggle = (entry: PermissionDetailEntry, to: boolean) => {
    // Draft enthält nur Abweichungen vom Rollen-Default.
    setDraft((d) => {
      const next = { ...d }
      if (to === entry.roleGranted) delete next[entry.key]
      else next[entry.key] = to
      return next
    })
  }

  const requestToggle = (entry: PermissionDetailEntry) => {
    const current = effective.get(entry.key) ?? entry.roleGranted
    const to = !current
    // Kritische Änderungen (v.a. Gewähren sensibler Rechte) bestätigen lassen.
    if (entry.dangerous && to !== entry.roleGranted) {
      setDangerous({ key: entry.key, to })
      return
    }
    applyToggle(entry, to)
  }

  const requestBulk = (category: string, enable: boolean) => {
    const group = groups.find((g) => g.meta.key === category)
    if (!group) return
    const affected = group.entries.filter((e) => (effective.get(e.key) ?? e.roleGranted) !== enable).length
    if (affected === 0) return
    setBulk({ category, enable, count: affected })
  }

  const applyBulk = () => {
    if (!bulk || !detail) return
    const group = groups.find((g) => g.meta.key === bulk.category)
    if (!group) return
    setDraft((d) => {
      const next = { ...d }
      for (const e of group.entries) {
        if (bulk.enable === e.roleGranted) delete next[e.key]
        else next[e.key] = bulk.enable
      }
      return next
    })
    setBulk(null)
  }

  const save = async () => {
    setSaving(true)
    setSaveError(null)
    try {
      const updated = await api.adminSaveUserPermissions(userId, draft)
      setDetail(updated)
      setDraft(draftFromDetail(updated.permissions))
      setReview(false)
      setEditMode(false)
      notify('Berechtigungen gespeichert', 'success')
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Speichern fehlgeschlagen')
    } finally {
      setSaving(false)
    }
  }

  const toggleCategory = (key: string) => {
    setCollapsed((s) => {
      const next = new Set(s)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  return (
    <>
      <Link
        to="/admin/users"
        onClick={(e) => {
          if (dirtyCount > 0) {
            e.preventDefault()
            setConfirmLeave(true)
          }
        }}
      >
        ← Zurück zu Benutzern
      </Link>

      <div className="card" style={{ marginTop: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <Avatar name={detail.displayName} size={44} />
          <div style={{ flex: 1, minWidth: 200 }}>
            <h2 style={{ margin: 0 }}>{detail.displayName}</h2>
            <div className="muted">
              {detail.username} · {detail.organisation}
            </div>
          </div>
          <span className="badge approved">{detail.role}</span>
          <span className={detail.enabled ? 'badge approved' : 'badge'}>
            {detail.enabled ? 'Active' : 'Deaktiviert'}
          </span>
        </div>
        <ol
          aria-label="Zugangskette: Benutzer, Rolle, Berechtigungen, effektiver Zugang"
          style={{
            listStyle: 'none',
            margin: '12px 0 0',
            padding: '10px 12px',
            display: 'flex',
            gap: 8,
            alignItems: 'center',
            flexWrap: 'wrap',
            background: 'var(--primary-soft)',
            border: '1px solid var(--primary-border)',
            borderRadius: 'var(--radius)',
            fontSize: 13,
          }}
        >
          <li>
            <b>Benutzer</b> {detail.username}
          </li>
          <li aria-hidden="true">→</li>
          <li>
            <b>Rolle</b> {detail.role}
          </li>
          <li aria-hidden="true">→</li>
          <li>
            <b>Berechtigungen</b> {roleCount} aus der Rolle
            {overrideCount > 0 ? `, ${overrideCount} individuell angepasst` : ', keine Anpassung'}
          </li>
          <li aria-hidden="true">→</li>
          <li>
            <b>Effektiver Zugang</b> {effectiveCount} Berechtigungen
          </li>
        </ol>
        <div className="grid stats" style={{ marginTop: 12 }}>
          <div className="card stat">
            <h3>Rollen-Berechtigungen</h3>
            <div className="value">
              {roleCount}{' '}
              <span className="muted" style={{ fontSize: 13 }}>
                ({detail.role})
              </span>
            </div>
          </div>
          <div className="card stat">
            <h3>Individuelle Overrides</h3>
            <div className="value">{overrideCount}</div>
          </div>
          <div className="card stat">
            <h3>Effektive Berechtigungen</h3>
            <div className="value">{effectiveCount}</div>
          </div>
        </div>
      </div>

      <div className="row" role="tablist" aria-label="Permissions-Ansicht" style={{ margin: '12px 0' }}>
        <button
          role="tab"
          aria-selected={tab === 'effective'}
          className={tab === 'effective' ? undefined : 'secondary'}
          onClick={() => setTab('effective')}
        >
          Effective permissions
        </button>
        <button
          role="tab"
          aria-selected={tab === 'compare'}
          className={tab === 'compare' ? undefined : 'secondary'}
          onClick={() => setTab('compare')}
        >
          Role vs user
        </button>
        <div style={{ flex: 1 }} />
        {canEdit && !editMode && (
          <button onClick={() => setEditMode(true)}>
            <Icon name="edit" size={14} /> Berechtigungen bearbeiten
          </button>
        )}
        {canEdit && editMode && (
          <button
            className="secondary"
            onClick={() => {
              if (detail) setDraft(draftFromDetail(detail.permissions))
              setEditMode(false)
            }}
          >
            Fertig
          </button>
        )}
      </div>

      {tab === 'effective' && (
        <>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <Icon name="search" size={16} />
            <input
              aria-label="Search permissions"
              placeholder="Berechtigungen suchen … (z.B. AI, Patient)"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ flex: 1, minWidth: 200 }}
            />
          </div>
          {groups.length === 0 && <p className="muted">Keine Berechtigungen gefunden.</p>}
          {groups.map((g) => {
            const isCollapsed = collapsed.has(g.meta.key)
            const shownEnabled = g.entries.filter((e) =>
              editMode ? (effective.get(e.key) ?? e.roleGranted) : e.effective,
            ).length
            return (
              <div key={g.meta.key} className="card" style={{ marginBottom: 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    className="secondary"
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleCategory(g.meta.key)}
                    style={{ flex: 1, textAlign: 'left' }}
                  >
                    <Icon name={g.meta.icon} size={15} /> {g.meta.label} · {shownEnabled} / {g.total} enabled{' '}
                    {isCollapsed ? '▸' : '▾'}
                  </button>
                  {canEdit && editMode && (
                    <>
                      <button
                        className="secondary"
                        title={`Alle ${g.meta.label}-Rechte gewähren`}
                        onClick={() => requestBulk(g.meta.key, true)}
                      >
                        Alle gewähren
                      </button>
                      <button
                        className="secondary"
                        title={`Alle ${g.meta.label}-Rechte entziehen`}
                        onClick={() => requestBulk(g.meta.key, false)}
                      >
                        Alle entziehen
                      </button>
                    </>
                  )}
                </div>
                {!isCollapsed && (
                  <ul style={{ listStyle: 'none', margin: '8px 0 0', padding: 0 }}>
                    {g.entries.map((e) => (
                      <PermissionRow
                        key={e.key}
                        entry={e}
                        editMode={canEdit && editMode}
                        checked={effective.get(e.key) ?? e.roleGranted}
                        onToggle={() => requestToggle(e)}
                      />
                    ))}
                  </ul>
                )}
              </div>
            )
          })}
        </>
      )}

      {tab === 'compare' && <CompareTable detail={detail} />}

      {dirtyCount > 0 && (
        <div
          role="status"
          style={{
            position: 'sticky',
            bottom: 12,
            display: 'flex',
            alignItems: 'center',
            gap: 12,
            background: 'var(--card)',
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius-lg)',
            padding: '12px 16px',
            boxShadow: 'var(--shadow-sm)',
            marginTop: 12,
            flexWrap: 'wrap',
          }}
        >
          <b>{dirtyCount} ungespeicherte Änderungen</b>
          <div style={{ flex: 1 }} />
          <button
            className="secondary"
            onClick={() => {
              if (detail) setDraft(draftFromDetail(detail.permissions))
            }}
          >
            Verwerfen
          </button>
          <button onClick={() => setReview(true)}>Prüfen &amp; speichern</button>
        </div>
      )}

      {bulk && (
        <ConfirmDialog
          title={`Alle ${bulk.category}-Rechte ${bulk.enable ? 'gewähren' : 'entziehen'}?`}
          body={
            <p>
              {bulk.count} Berechtigung{bulk.count === 1 ? '' : 'en'} {bulk.count === 1 ? 'wird' : 'werden'}{' '}
              für <b>{detail.displayName}</b> geändert.
            </p>
          }
          confirmLabel="Änderung bestätigen"
          onConfirm={applyBulk}
          onCancel={() => setBulk(null)}
        />
      )}

      {dangerous && (
        <ConfirmDialog
          title={`${dangerous.key} ${dangerous.to ? 'gewähren' : 'entziehen'}?`}
          body={
            <>
              <p>
                {dangerous.to
                  ? 'Damit erhält der Benutzer zusätzlichen sensiblen Zugriff. Nur fortfahren, wenn dies beabsichtigt ist.'
                  : 'Damit wird dem Benutzer sensibler Zugriff entzogen.'}
              </p>
              <p className="muted">Die Änderung wird auditiert (USER_PERMISSION_GRANTED/REVOKED).</p>
            </>
          }
          confirmLabel="Trotzdem fortfahren"
          danger={dangerous.to}
          onConfirm={() => {
            const entry = detail.permissions.find((p) => p.key === dangerous.key)
            if (entry) applyToggle(entry, dangerous.to)
            setDangerous(null)
          }}
          onCancel={() => setDangerous(null)}
        />
      )}

      {confirmLeave && (
        <Modal title="Änderungen verwerfen?" onClose={() => setConfirmLeave(false)}>
          <p>
            {dirtyCount} ungespeicherte Änderung{dirtyCount === 1 ? '' : 'en'} gehen verloren.
          </p>
          <div className="row">
            <Link className="link-btn" to="/admin/users">
              Verwerfen
            </Link>
            <button className="secondary" onClick={() => setConfirmLeave(false)}>
              Weiter bearbeiten
            </button>
          </div>
        </Modal>
      )}

      {review && (
        <Modal title="Berechtigungsänderungen" onClose={() => setReview(false)}>
          {' '}
          <h4>Hinzugefügt ({changes.added.length})</h4>
          {changes.added.length === 0 ? (
            <p className="muted">–</p>
          ) : (
            <ul>
              {changes.added.map((c) => (
                <li key={c.key}>
                  {c.key} {c.dangerous && <span className="badge">sensibel</span>}
                </li>
              ))}
            </ul>
          )}
          <h4>Entfernt ({changes.removed.length})</h4>
          {changes.removed.length === 0 ? (
            <p className="muted">–</p>
          ) : (
            <ul>
              {changes.removed.map((c) => (
                <li key={c.key}>
                  {c.key} {c.dangerous && <span className="badge">sensibel</span>}
                </li>
              ))}
            </ul>
          )}
          {saveError && <div className="error">{saveError}</div>}
          <div className="row">
            <button disabled={saving} onClick={() => void save()}>
              {saving ? 'Speichert …' : 'Änderungen speichern'}
            </button>
            <button className="secondary" disabled={saving} onClick={() => setReview(false)}>
              Abbrechen
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}

function PermissionRow({
  entry,
  editMode,
  checked,
  onToggle,
}: {
  entry: PermissionDetailEntry
  editMode: boolean
  checked: boolean
  onToggle: () => void
}) {
  const info = sourceInfo(entry.source)
  return (
    <li
      style={{
        display: 'flex',
        alignItems: 'flex-start',
        gap: 10,
        padding: '8px 0',
        borderTop: '1px solid var(--border)',
      }}
    >
      {editMode ? (
        <input
          type="checkbox"
          aria-label={entry.label}
          checked={checked}
          onChange={onToggle}
          style={{ marginTop: 4 }}
        />
      ) : (
        <span aria-hidden="true" style={{ minWidth: 20 }}>
          {checked ? '✓' : '✕'}
        </span>
      )}
      <div style={{ flex: 1 }}>
        <div>
          {entry.label}{' '}
          {entry.dangerous && (
            <span className="badge" title="Sensible Berechtigung">
              sensibel
            </span>
          )}
        </div>
        <div className="muted" style={{ fontSize: 12 }}>
          {entry.key} · {entry.description}
        </div>
        <div className="muted" style={{ fontSize: 12 }}>
          {info.tone === 'granted' && '✓ '}
          {info.tone === 'denied' && info.badge === 'Denied' && '✕ '}
          {info.tone === 'inherited' && '↔ '}
          {info.origin}
        </div>
      </div>
      <span className={checked ? 'badge approved' : 'badge'}>{info.badge}</span>
    </li>
  )
}

function CompareTable({ detail }: { detail: UserPermissionsDetail }) {
  const deviations = detail.permissions.filter((p) => p.override != null).length
  return (
    <div className="card">
      <p className="muted" style={{ marginTop: 0 }}>
        {deviations} Abweichung{deviations === 1 ? '' : 'en'} von der Rolle <b>{detail.role}</b>.
      </p>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Permission</th>
              <th>Role</th>
              <th>User</th>
            </tr>
          </thead>
          <tbody>
            {detail.permissions.map((p) => {
              const deviates = p.override != null
              return (
                <tr key={p.key} style={deviates ? { background: 'var(--mark, #fff8e1)' } : undefined}>
                  <td>
                    {p.key}
                    <div className="muted" style={{ fontSize: 12 }}>
                      {p.label}
                    </div>
                  </td>
                  <td>{p.roleGranted ? '✓' : '✕'}</td>
                  <td>
                    {p.effective ? '✓' : '✕'}
                    {deviates && (
                      <span className="badge" style={{ marginLeft: 6 }}>
                        {p.override ? 'Grant' : 'Deny'}
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
