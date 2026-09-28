import { Fragment, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, roleLabel } from '../api'
import { useAuth } from '../auth'
import { hasPermission } from '../rolePermissions'
import { categoryMeta, formatDateTime, groupByCategory, sourceInfo } from '../permissions'
import { Avatar, EmptyState, ErrorPanel, Icon, Modal, Skeleton, useToast } from '../ui'
import type {
  AdminUser,
  AiConsent,
  AiModels,
  AuditEntry,
  PermissionCatalogEntry,
  PermissionsOverview,
  PromptEntry,
  ProviderEntry,
  Role,
  RoleEntry,
  UserContact,
  UserPermissionsDetail,
} from '../types'
import './AdminControlCenter.css'

/**
 * Enterprise Admin Control Center.
 *
 * Display-only console over the existing authorization model (roles,
 * permissions, overrides, audit, AI + system config). All enforcement stays
 * server-side: every mutation uses the existing admin endpoints (USER_READ /
 * USER_CREATE / USER_UPDATE / USER_ROLE_ASSIGN / ...), the backend re-checks
 * each request and returns 403/400 where applicable.
 */

type TabId =
  | 'overview'
  | 'users'
  | 'roles'
  | 'permissions'
  | 'groups'
  | 'matrix'
  | 'effective'
  | 'audit'
  | 'ai'
  | 'system'
  | 'security'

const TABS: { id: TabId; label: string }[] = [
  { id: 'overview', label: 'Overview' },
  { id: 'users', label: 'Users' },
  { id: 'roles', label: 'Roles' },
  { id: 'permissions', label: 'Permissions' },
  { id: 'groups', label: 'Permission Groups' },
  { id: 'matrix', label: 'Assignments & Matrix' },
  { id: 'effective', label: 'Effective Access' },
  { id: 'audit', label: 'Audit Log' },
  { id: 'ai', label: 'AI Configuration' },
  { id: 'system', label: 'System' },
  { id: 'security', label: 'Security' },
]

type Risk = 'HIGH' | 'MEDIUM' | 'LOW'

const SENSITIVE_CATEGORIES = new Set(['USERS', 'AUDIT', 'AI', 'CONSENT', 'SETTINGS'])

function riskOf(entry: { dangerous: boolean; category: string }): Risk {
  if (entry.dangerous) return 'HIGH'
  if (SENSITIVE_CATEGORIES.has(entry.category)) return 'MEDIUM'
  return 'LOW'
}

function riskText(risk: Risk): string {
  if (risk === 'HIGH') return 'High — sensitive access, changes need extra care'
  if (risk === 'MEDIUM') return 'Medium — administrative or AI-related access'
  return 'Low — everyday clinical or organisational access'
}

/** Plain-language modules derived from permission categories. */
function moduleLabel(category: string): string {
  const meta = categoryMeta(category)
  return meta.label
}

function whyText(p: {
  effective: boolean
  roleGranted: boolean
  override: boolean | null
  source: string
}): string {
  if (p.override === true)
    return p.roleGranted
      ? 'Granted — in role, confirmed by individual override'
      : 'Granted — individual override adds access the role does not include'
  if (p.override === false)
    return p.roleGranted
      ? 'Denied — individual override removes access the role would grant'
      : 'Denied — neither role nor override grants access'
  if (p.effective) return 'Granted — included in the assigned role'
  return 'Denied — not included in the assigned role'
}

export default function AdminControlCenter() {
  const { user } = useAuth()
  const { notify } = useToast()
  const [tab, setTab] = useState<TabId>('users')

  const [users, setUsers] = useState<AdminUser[]>([])
  const [catalog, setCatalog] = useState<PermissionCatalogEntry[]>([])
  const [roles, setRoles] = useState<RoleEntry[]>([])
  const [overview, setOverview] = useState<PermissionsOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Per-user effective-access details (fetched on demand, cached).
  const [details, setDetails] = useState<Record<number, UserPermissionsDetail>>({})
  const [detailsLoading, setDetailsLoading] = useState<Record<number, boolean>>({})
  const [preloadBusy, setPreloadBusy] = useState(false)

  // Embedded operational data (best effort — tabs degrade gracefully).
  const [auditRows, setAuditRows] = useState<AuditEntry[]>([])
  const [auditTotal, setAuditTotal] = useState<number | null>(null)
  const [providers, setProviders] = useState<ProviderEntry[]>([])
  const [prompts, setPrompts] = useState<PromptEntry[]>([])
  const [aiModels, setAiModels] = useState<AiModels | null>(null)
  const [consent, setConsent] = useState<AiConsent | null>(null)
  const [consentSaving, setConsentSaving] = useState(false)

  const canCreateUser = hasPermission(user, 'USER_CREATE')
  const canUpdateUser = hasPermission(user, 'USER_UPDATE')
  const canAssignRole = hasPermission(user, 'USER_ROLE_ASSIGN')
  const canResetPassword = hasPermission(user, 'USER_PASSWORD_RESET')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    Promise.allSettled([
      api.adminUsers(),
      api.permissionCatalog(),
      api.permissionRoles(),
      api.permissionsOverview(),
      api.auditPage(0, 15, '', 'ALL'),
      api.adminProviders().catch(() => [] as ProviderEntry[]),
      api.adminPrompts().catch(() => [] as PromptEntry[]),
      api.aiModels().catch(() => null),
      api.aiConsent().catch(() => null),
    ]).then((results) => {
      if (cancelled) return
      const [u, c, r, o, a] = results
      if (u.status === 'fulfilled') setUsers(u.value)
      else setError(u.reason instanceof Error ? u.reason.message : 'Users could not be loaded')
      if (c.status === 'fulfilled') setCatalog(c.value)
      if (r.status === 'fulfilled') setRoles(r.value)
      if (o.status === 'fulfilled') setOverview(o.value)
      if (a.status === 'fulfilled') {
        setAuditRows(a.value.content)
        setAuditTotal(a.value.totalElements)
      }
      const pv = results[5]
      if (pv.status === 'fulfilled') setProviders(pv.value as ProviderEntry[])
      const pr = results[6]
      if (pr.status === 'fulfilled') setPrompts(pr.value as PromptEntry[])
      const am = results[7]
      if (am.status === 'fulfilled') setAiModels(am.value as AiModels | null)
      const co = results[8]
      if (co.status === 'fulfilled') setConsent(co.value as AiConsent | null)
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const reloadUsers = async () => {
    try {
      setUsers(await api.adminUsers())
      setOverview(await api.permissionsOverview().catch(() => overview as PermissionsOverview))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Users could not be reloaded')
    }
  }

  const loadDetail = async (id: number) => {
    if (details[id] || detailsLoading[id]) return
    setDetailsLoading((s) => ({ ...s, [id]: true }))
    try {
      const d = await api.adminUserPermissions(id)
      setDetails((s) => ({ ...s, [id]: d }))
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Access details could not be loaded', 'error')
    } finally {
      setDetailsLoading((s) => ({ ...s, [id]: false }))
    }
  }

  const preloadAllDetails = async () => {
    if (preloadBusy) return
    setPreloadBusy(true)
    try {
      const missing = users.filter((u) => !details[u.id])
      const loaded = await Promise.all(missing.map((u) => api.adminUserPermissions(u.id)))
      setDetails((s) => {
        const next = { ...s }
        loaded.forEach((d) => {
          next[d.id] = d
        })
        return next
      })
      notify(`Access details loaded for ${loaded.length} users`, 'success')
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Bulk load failed', 'error')
    } finally {
      setPreloadBusy(false)
    }
  }

  const roleMap = useMemo(() => new Map(roles.map((r) => [r.role, new Set(r.permissions)])), [roles])
  const catalogByKey = useMemo(() => new Map(catalog.map((c) => [c.key, c])), [catalog])

  /** Users receiving a permission: exact when detail loaded, else role-default estimate. */
  const usersForPermission = useMemo(() => {
    const map = new Map<string, { user: AdminUser; via: string; exact: boolean }[]>()
    for (const c of catalog) map.set(c.key, [])
    for (const u of users) {
      const d = details[u.id]
      if (d) {
        for (const p of d.permissions) {
          if (p.effective) {
            const via =
              p.override === true && !p.roleGranted
                ? 'Individual override'
                : p.override === true
                  ? 'Role + override'
                  : `Role ${u.role}`
            map.get(p.key)?.push({ user: u, via, exact: true })
          }
        }
      } else {
        const granted = roleMap.get(u.role)
        for (const c of catalog) {
          if (granted?.has(c.key))
            map.get(c.key)?.push({ user: u, via: `Role ${u.role} (estimate)`, exact: false })
        }
      }
    }
    return map
  }, [catalog, users, details, roleMap, catalogByKey])

  const rolesForPermission = useMemo(() => {
    const map = new Map<string, Role[]>()
    for (const c of catalog) {
      const list: Role[] = []
      for (const r of roles) {
        if (r.permissions.includes(c.key)) list.push(r.role)
      }
      map.set(c.key, list)
    }
    return map
  }, [catalog, roles])

  if (loading) return <Skeleton lines={8} label="Admin Control Center is loading" />
  if (error && users.length === 0)
    return <ErrorPanel message={error} onRetry={() => window.location.reload()} />

  return (
    <>
      <div className="acc-hero">
        <span
          className="acc-muted"
          style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}
        >
          Admin Control Center
        </span>
        <h2>
          <Icon name="shield" /> Benutzer, Rollen & Berechtigungen
        </h2>
        <p className="acc-muted" style={{ margin: '0 0 4px' }}>
          Enterprise authorization console — who can access what, and why. All changes are enforced and
          audited server-side; this view explains the model in plain language.
        </p>
        <div className="acc-chips" aria-label="Environment">
          <span className="acc-chip">{users.length} users</span>
          <span className="acc-chip">{roles.length} roles</span>
          <span className="acc-chip">{catalog.length} permissions</span>
          {overview && <span className="acc-chip-warn acc-chip">{overview.customOverrides} overrides</span>}
          <span className="acc-chip-neutral acc-chip">
            Role model: flat (no inheritance) + per-user overrides
          </span>
        </div>
      </div>

      {error && <ErrorPanel message={error} onRetry={() => void reloadUsers()} />}

      <div className="acc-tabs" role="tablist" aria-label="Control Center sections">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? undefined : 'secondary'}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <OverviewTab
          overview={overview}
          users={users}
          roles={roles}
          catalog={catalog}
          auditTotal={auditTotal}
          providers={providers}
          prompts={prompts}
          consent={consent}
          onGo={setTab}
        />
      )}
      {tab === 'users' && (
        <UsersTab
          users={users}
          roles={roles}
          details={details}
          detailsLoading={detailsLoading}
          onExpand={loadDetail}
          onReload={reloadUsers}
          canCreateUser={canCreateUser}
          canUpdateUser={canUpdateUser}
          canAssignRole={canAssignRole}
          canResetPassword={canResetPassword}
          notify={notify}
        />
      )}
      {tab === 'roles' && <RolesTab roles={roles} catalog={catalog} users={users} />}
      {tab === 'permissions' && (
        <PermissionsTab
          catalog={catalog}
          rolesForPermission={rolesForPermission}
          usersForPermission={usersForPermission}
          detailsLoaded={Object.keys(details).length}
          totalUsers={users.length}
          preloadBusy={preloadBusy}
          onPreload={preloadAllDetails}
        />
      )}
      {tab === 'groups' && <GroupsTab catalog={catalog} roles={roles} />}
      {tab === 'matrix' && (
        <MatrixTab
          roles={roles}
          catalog={catalog}
          users={users}
          details={details}
          canAssignRole={canAssignRole}
          canUpdateUser={canUpdateUser}
          onReload={reloadUsers}
          notify={notify}
        />
      )}
      {tab === 'effective' && (
        <EffectiveTab users={users} details={details} detailsLoading={detailsLoading} onExpand={loadDetail} />
      )}
      {tab === 'audit' && <AuditTab rows={auditRows} total={auditTotal} />}
      {tab === 'ai' && <AiTab providers={providers} prompts={prompts} aiModels={aiModels} />}
      {tab === 'system' && (
        <SystemTab
          consent={consent}
          onConsent={setConsent}
          saving={consentSaving}
          setSaving={setConsentSaving}
          notify={notify}
        />
      )}
      {tab === 'security' && (
        <SecurityTab users={users} roles={roles} catalog={catalog} details={details} overview={overview} />
      )}
    </>
  )
}

/* ============================== OVERVIEW ============================== */

function OverviewTab(props: {
  overview: PermissionsOverview | null
  users: AdminUser[]
  roles: RoleEntry[]
  catalog: PermissionCatalogEntry[]
  auditTotal: number | null
  providers: ProviderEntry[]
  prompts: PromptEntry[]
  consent: AiConsent | null
  onGo: (t: TabId) => void
}) {
  const { overview, users, roles, catalog, auditTotal, providers, prompts, consent, onGo } = props
  const admins = users.filter((u) => u.role === 'ADMIN' && u.enabled)
  const disabled = users.filter((u) => !u.enabled)
  const withOverrides = users.filter((u) => u.customOverrideCount > 0)
  const dangerousCount = catalog.filter((c) => c.dangerous).length
  const activeProvider = providers.find((p) => p.current)

  return (
    <>
      <div className="acc-kpis">
        <div className="acc-kpi">
          <h3>
            <Icon name="users" size={14} /> Users
          </h3>
          <div className="acc-kpi-value">{overview?.users ?? users.length}</div>
          <div className="acc-kpi-sub">
            {admins.length} admins · {disabled.length} disabled
          </div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="shield" size={14} /> Roles
          </h3>
          <div className="acc-kpi-value">{overview?.roles ?? roles.length}</div>
          <div className="acc-kpi-sub">{roles.map((r) => r.role).join(' · ')}</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="doc" size={14} /> Permissions
          </h3>
          <div className="acc-kpi-value">{catalog.length}</div>
          <div className="acc-kpi-sub">{dangerousCount} high-sensitivity</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="edit" size={14} /> Overrides
          </h3>
          <div className="acc-kpi-value">{overview?.customOverrides ?? 0}</div>
          <div className="acc-kpi-sub">{withOverrides.length} users deviate from role</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="audit" size={14} /> Audit events
          </h3>
          <div className="acc-kpi-value">{auditTotal ?? '–'}</div>
          <div className="acc-kpi-sub">organisation scope</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="sparkles" size={14} /> AI plane
          </h3>
          <div className="acc-kpi-value">{prompts.length}</div>
          <div className="acc-kpi-sub">
            Provider: {activeProvider?.name ?? '–'} · Consent:{' '}
            {consent ? (consent.externalAiConsent ? 'external ✓' : 'local only') : '–'}
          </div>
        </div>
      </div>

      <div className="acc-grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>How access works here</h3>
          <ol className="acc-muted" style={{ margin: '0 0 8px', paddingLeft: 18, fontSize: 13.5 }}>
            <li>
              <b>Role default</b> — each user has exactly one role (ADMIN, THERAPIST, MITARBEITER) which
              grants a fixed permission set.
            </li>
            <li>
              <b>Individual override</b> — an admin can grant or deny single permissions per user. Overrides
              always win over the role.
            </li>
            <li>
              <b>Effective access</b> — what the user can actually do = role ± overrides. The backend
              re-checks this on every request.
            </li>
          </ol>
          <div className="acc-chips">
            <span className="acc-chip">ADMIN: all except own activity feed</span>
            <span className="acc-chip">THERAPIST: clinical work</span>
            <span className="acc-chip">MITARBEITER: read + appointments</span>
          </div>
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Role distribution</h3>
          {roles.map((r) => {
            const count = users.filter((u) => u.role === r.role).length
            const pct = users.length ? Math.round((count / users.length) * 100) : 0
            return (
              <div key={r.role} style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <span style={{ width: 110 }}>
                  <b>{roleLabel(r.role)}</b> <span className="acc-muted">({count})</span>
                </span>
                <span className="acc-bar" style={{ flex: 1 }}>
                  <span style={{ width: `${pct}%` }} />
                </span>
                <span className="acc-muted">{r.permissionCount} perms</span>
              </div>
            )
          })}
          <div className="row" style={{ marginTop: 10 }}>
            <button className="secondary" onClick={() => onGo('matrix')}>
              Open assignment matrix
            </button>
            <button className="secondary" onClick={() => onGo('security')}>
              Security posture
            </button>
          </div>
        </div>
      </div>

      <div className="acc-grid-3" style={{ marginTop: 12 }}>
        <QuickLink
          title="Review user access"
          hint="Search users, see effective access and the reason behind every grant."
          onGo={() => onGo('effective')}
        />
        <QuickLink
          title="Understand a role"
          hint="Assigned permissions, members, affected modules."
          onGo={() => onGo('roles')}
        />
        <QuickLink
          title="Understand a permission"
          hint="Category, risk, which roles and users receive it."
          onGo={() => onGo('permissions')}
        />
      </div>
    </>
  )
}

function QuickLink({ title, hint, onGo }: { title: string; hint: string; onGo: () => void }) {
  return (
    <div className="card">
      <b>{title}</b>
      <p className="acc-muted">{hint}</p>
      <button className="secondary" onClick={onGo}>
        Open →
      </button>
    </div>
  )
}

/* ============================== USERS ============================== */

function UsersTab(props: {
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
      notify(`${editUser.username} saved`, 'success')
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
      notify(`Password for ${dialog.username} reset`, 'success')
      setDialog(null)
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Password could not be reset')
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
          <h3>Custom permission overrides</h3>
          <div className="value">{customOverrides}</div>
        </div>
        <div className="card stat">
          <h3>Admins</h3>
          <div className="value">{admins}</div>
        </div>
        <div className="card stat">
          <h3>Users with custom permissions</h3>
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
function UserEffectiveAccess({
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
    return <p className="acc-muted">Open to load the Effective Access view (role + overrides + reasons).</p>

  const granted = detail.permissions.filter((p) => p.effective).length
  const denied = detail.permissions.length - granted
  const overrides = detail.permissions.filter((p) => p.override != null).length

  return (
    <div>
      <div className="acc-chips" style={{ marginBottom: 8 }}>
        <span className="acc-chip">{granted} can access</span>
        <span className="acc-chip-neutral acc-chip">{denied} cannot access</span>
        {overrides > 0 ? (
          <span className="acc-chip-warn acc-chip">
            {overrides} deviate from role {detail.role}
          </span>
        ) : (
          <span className="acc-chip">matches role {detail.role} exactly</span>
        )}
        {!detail.enabled && (
          <span className="acc-chip-danger acc-chip">account disabled — no access at all</span>
        )}
      </div>
      {!compact && (
        <div className="acc-toolbar">
          <input
            type="search"
            aria-label={`Search access of ${user.username}`}
            placeholder="Search this access — e.g. patient, AI, audit …"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <select
            aria-label="Granted or denied"
            value={show}
            onChange={(e) => setShow(e.target.value as typeof show)}
          >
            <option value="ALL">Granted + denied</option>
            <option value="GRANTED">Only: can access</option>
            <option value="DENIED">Only: cannot access</option>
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
                {gGranted} / {g.total} accessible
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
                          {p.effective ? 'Can: ' : 'Cannot: '}
                          {p.label.toLowerCase().startsWith('can') ? p.label : p.label}{' '}
                          {p.dangerous && <RiskBadge risk="HIGH" />}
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
      {groups.length === 0 && <p className="acc-muted">No permissions match this filter.</p>}
    </div>
  )
}

/* ============================== ROLES ============================== */

function RolesTab({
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

  if (roles.length === 0) return <p className="acc-muted">Roles are loading …</p>

  return (
    <>
      <div className="acc-toolbar">
        <input
          type="search"
          aria-label="Search roles"
          placeholder="Search roles or their permissions …"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <span className="acc-muted">
          Role defaults are read-only — per-user deviations live under “Manage rights”.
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
                <span className="acc-chip">{r.permissionCount} permissions</span>
                <span className="acc-chip-neutral acc-chip">{members.length} users</span>
              </div>
              <p className="acc-muted">
                {r.role === 'ADMIN' &&
                  'Full administration except the personal activity feed. Manages users, AI, audit and system.'}
                {r.role === 'THERAPIST' &&
                  'Clinical daily work: patients, documentation, notes, appointments, communication, own activity.'}
                {r.role === 'MITARBEITER' &&
                  'Assisting work: read access plus appointments and own activity. No clinical creation, no AI, no administration.'}
              </p>
              <div>
                <b style={{ fontSize: 13 }}>Affected modules</b>
                <div className="acc-chips" style={{ margin: '6px 0 10px' }}>
                  {modules.length === 0 && <span className="acc-muted">No module access.</span>}
                  {modules.map((g) => (
                    <span
                      key={g.meta.key}
                      className="acc-chip"
                      title={`${g.enabled} of ${g.total} permissions`}
                    >
                      {g.meta.label}: {g.enabled}/{g.total}
                    </span>
                  ))}
                </div>
              </div>
              <details className="acc-expand">
                <summary>Assigned permissions ({r.permissionCount}) ▸</summary>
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
                    No inheritance in this model: a role grants exactly this set. “Inherited” elsewhere means
                    “comes from the role”.
                  </p>
                </div>
              </details>
              <div>
                <b style={{ fontSize: 13 }}>Users with this role ({members.length})</b>
                {members.length === 0 && <p className="acc-muted">No users assigned.</p>}
                <ul style={{ margin: '6px 0 0', paddingLeft: 18, fontSize: 13.5 }}>
                  {members.slice(0, 8).map((m) => (
                    <li key={m.id}>
                      {m.displayName}{' '}
                      <span className="acc-muted">
                        ({m.username}
                        {m.enabled ? '' : ' · disabled'}
                        {m.customOverrideCount > 0 ? ` · +${m.customOverrideCount} individual` : ''})
                      </span>
                    </li>
                  ))}
                </ul>
                {members.length > 8 && (
                  <p className="acc-muted">+ {members.length - 8} more — see Users tab.</p>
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

function PermissionsTab(props: {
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
          aria-label="Search permissions"
          placeholder="Search permissions — key, label, description …"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select aria-label="Filter by category" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="ALL">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {categoryMeta(c).label}
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by risk"
          value={risk}
          onChange={(e) => setRisk(e.target.value as typeof risk)}
        >
          <option value="ALL">All risk levels</option>
          <option value="HIGH">High sensitivity</option>
          <option value="MEDIUM">Medium</option>
          <option value="LOW">Low</option>
        </select>
        <select
          aria-label="Filter by usage"
          value={grantedOnly}
          onChange={(e) => setGrantedOnly(e.target.value as typeof grantedOnly)}
        >
          <option value="ALL">Used + unused</option>
          <option value="GRANTED">Only granted ones</option>
          <option value="UNUSED">Only unused ones</option>
        </select>
      </div>
      <p className="acc-muted">
        {filtered.length} / {catalog.length} permissions · user lists are{' '}
        {detailsLoaded >= totalUsers && totalUsers > 0
          ? 'exact (all access details loaded)'
          : `partly estimated (${detailsLoaded}/${totalUsers} access details loaded)`}{' '}
        {detailsLoaded < totalUsers && (
          <button
            className="secondary"
            style={{ minHeight: 32, padding: '4px 12px' }}
            disabled={preloadBusy}
            onClick={onPreload}
          >
            {preloadBusy ? 'Loading …' : 'Load exact user lists'}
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
                {roleList.length} roles · {holders.length} users ▸
              </span>
            </summary>
            <div className="acc-expand-body">
              <p style={{ margin: '8px 0 4px' }}>{c.description}</p>
              <p className="acc-why">
                Sensitivity: {riskText(r)}.{' '}
                {c.dangerous &&
                  'Granting or revoking this additionally requires USER_ROLE_ASSIGN and is always audited.'}
              </p>
              <div className="acc-grid-2">
                <div>
                  <b style={{ fontSize: 13 }}>Roles using it ({roleList.length})</b>
                  {roleList.length === 0 ? (
                    <p className="acc-muted">
                      No role includes this by default — it can only arrive via individual override.{' '}
                      {c.key.startsWith('DOCUMENT_UPDATE') ||
                      c.key.startsWith('NOTE_UPDATE') ||
                      c.key.startsWith('APPOINTMENT_') ||
                      c.key.startsWith('DOCUMENT_DELETE') ||
                      c.key.startsWith('NOTE_DELETE') ||
                      c.key === 'ACTIVITY_READ_ORGANISATION'
                        ? 'Reserved: currently no endpoint uses it.'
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
                    Users receiving it ({holders.length}){!exact && ' — estimate'}
                  </b>
                  {holders.length === 0 ? (
                    <p className="acc-muted">Nobody currently receives this permission.</p>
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
                  {holders.length > 12 && <p className="acc-muted">+ {holders.length - 12} more.</p>}
                </div>
              </div>
              <p className="acc-why">
                Module: {moduleLabel(c.category)} · Category: {c.categoryLabel}
              </p>
            </div>
          </details>
        )
      })}
      {filtered.length === 0 && (
        <EmptyState title="No permissions match" hint="Adjust search or filters." icon="shield" />
      )}
    </>
  )
}

function RiskBadge({ risk }: { risk: Risk }) {
  return (
    <span
      className={`acc-risk ${risk === 'HIGH' ? 'acc-risk-high' : risk === 'MEDIUM' ? 'acc-risk-medium' : 'acc-risk-low'}`}
      title={riskText(risk)}
    >
      {risk === 'HIGH' ? '● High' : risk === 'MEDIUM' ? '● Medium' : '● Low'}
    </span>
  )
}

/* ============================== GROUPS ============================== */

function GroupsTab({ catalog, roles }: { catalog: PermissionCatalogEntry[]; roles: RoleEntry[] }) {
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
          aria-label="Search permission groups"
          placeholder="Search groups — e.g. AI, patients, audit …"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <span className="acc-muted">
          {groups.length} groups · categories are the backend catalog’s fixed grouping
        </span>
      </div>
      <div className="acc-grid-2">
        {groups.map((g) => {
          const high = g.entries.filter((e) => e.dangerous).length
          return (
            <details key={g.meta.key} className="acc-expand" open={groups.length <= 3}>
              <summary>
                <Icon name={g.meta.icon} size={15} /> {g.meta.label}
                <span className="acc-muted">{g.entries.length} permissions</span>
                {high > 0 && <span className="acc-chip-danger acc-chip">{high} high-sensitivity</span>}
              </summary>
              <div className="acc-expand-body">
                <table className="acc-matrix" aria-label={`${g.meta.label} coverage per role`}>
                  <thead>
                    <tr>
                      <th>Permission</th>
                      {roles.map((r) => (
                        <th key={r.role}>{r.role}</th>
                      ))}
                      <th>Risk</th>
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
                  Module: {moduleLabel(g.meta.key)} — controls {g.meta.label.toLowerCase()} screens and
                  endpoints.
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

function MatrixTab(props: {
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
      notify(`Role of ${u.username} changed to ${role}`, 'success')
      onReload()
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Role could not be changed', 'error')
      onReload()
    }
  }

  return (
    <>
      <div className="card" style={{ marginBottom: 12 }}>
        <h3 style={{ marginTop: 0 }}>Role → Permission overview</h3>
        <div className="acc-toolbar">
          <input
            type="search"
            aria-label="Filter matrix permissions"
            placeholder="Filter permissions …"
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
              Clear
            </button>
          )}
        </div>
        <div className="table-scroll">
          <table className="acc-matrix" aria-label="Role permission matrix">
            <thead>
              <tr>
                <th>Permission ({visibleCatalog.length})</th>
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
          Read-only matrix from the backend role defaults. Dots with outline (in user tables) mark individual
          overrides.
        </p>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>User → Role assignments</h3>
        <div className="acc-toolbar">
          <input
            type="search"
            aria-label="Filter assignment users"
            placeholder="Filter users …"
            value={userQ}
            onChange={(e) => setUserQ(e.target.value)}
          />
          <span className="acc-muted">
            {visibleUsers.length} users · role changes apply organisation-wide and are audited
          </span>
        </div>
        <div className="table-scroll">
          <table aria-label="User role assignments">
            <thead>
              <tr>
                <th>User</th>
                <th>Current role</th>
                <th>Effective</th>
                <th>Overrides</th>
                <th>Status</th>
                {(canAssignRole || canUpdateUser) && <th>Change</th>}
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
                        <span className="acc-muted"> ✓ exact</span>
                      ) : (
                        <span className="acc-muted"> (role-based)</span>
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
                        {u.enabled ? 'Active' : 'Disabled'}
                      </span>
                    </td>
                    {(canAssignRole || canUpdateUser) && (
                      <td>
                        {canAssignRole ? (
                          <select
                            aria-label={`Change role for ${u.username}`}
                            value={u.role}
                            onChange={(e) => void changeRole(u, e.target.value)}
                          >
                            <option value="ADMIN">Admin</option>
                            <option value="THERAPIST">Therapist</option>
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

function EffectiveTab({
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
          Inspect user:{' '}
          <select
            aria-label="Inspect user"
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
          Compare with:{' '}
          <select
            aria-label="Compare with user"
            value={compareId}
            onChange={(e) => setCompareId(e.target.value === '' ? '' : Number(e.target.value))}
          >
            <option value="">— none —</option>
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
      {!current && <EmptyState title="No users" hint="No users available." icon="users" />}
      {current && (
        <>
          {compareDetail && compareUser && (
            <div className="card" style={{ marginBottom: 12 }}>
              <b>
                Difference: {current.displayName} vs. {compareUser.displayName} ({comparison.length})
              </b>
              {comparison.length === 0 && (
                <p className="acc-muted">Both users have identical effective access.</p>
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
                <p className="acc-muted">+ {comparison.length - 20} more differences.</p>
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
                  {current.username} · {current.organisation} · role {current.role}
                </div>
              </div>
              <span style={{ marginLeft: 'auto' }}>
                <Link className="link-btn" to={`/admin/users/${current.id}/permissions`}>
                  Manage rights →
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

function AuditTab({ rows, total }: { rows: AuditEntry[]; total: number | null }) {
  const [q, setQ] = useState('')
  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase()
    if (!query) return rows
    return rows.filter((r) =>
      (r.actor + ' ' + r.action + ' ' + (r.detail ?? '')).toLowerCase().includes(query),
    )
  }, [rows, q])

  return (
    <>
      <div className="acc-toolbar">
        <input
          type="search"
          aria-label="Search recent audit events"
          placeholder="Search recent events — actor, action, detail …"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <span className="acc-muted">
          Latest {rows.length}
          {total != null ? ` of ${total}` : ''} organisation events
        </span>
        <Link className="link-btn" to="/audit">
          Full Audit Log →
        </Link>
      </div>
      <div className="card">
        {filtered.length === 0 && <p className="acc-muted">No audit events match.</p>}
        <ul className="timeline" style={{ margin: 0 }}>
          {filtered.map((r) => (
            <li key={r.id}>
              <span className="timeline-time">{formatDateTime(r.createdAt)}</span>
              <div className="timeline-body">
                <span className="badge">{r.action}</span>
                <span>
                  <b>{r.actor}</b>
                  {r.patientId ? ` · Patient #${r.patientId}` : ''}
                  {r.entityType && r.entityId ? ` · ${r.entityType} #${r.entityId}` : ''}
                </span>
                <span className="timeline-meta">
                  {[r.model, r.promptVersion, r.detail].filter(Boolean).join(' · ')}
                </span>
              </div>
            </li>
          ))}
        </ul>
        <p className="acc-why">
          Permission changes (USER_PERMISSION_GRANTED / REVOKED), role changes and logins appear here with
          actor, timestamp and detail. CSV export lives in the full Audit Log.
        </p>
      </div>
    </>
  )
}

/* ============================== AI ============================== */

function AiTab({
  providers,
  prompts,
  aiModels,
}: {
  providers: ProviderEntry[]
  prompts: PromptEntry[]
  aiModels: AiModels | null
}) {
  const active = providers.find((p) => p.current)
  return (
    <>
      <div className="acc-kpis">
        <div className="acc-kpi">
          <h3>
            <Icon name="sparkles" size={14} /> Active provider
          </h3>
          <div className="acc-kpi-value" style={{ fontSize: 20 }}>
            {active?.name ?? '–'}
          </div>
          <div className="acc-kpi-sub">Model: {active?.model ?? aiModels?.defaultModel ?? '–'}</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="doc" size={14} /> Prompt versions
          </h3>
          <div className="acc-kpi-value">{prompts.length}</div>
          <div className="acc-kpi-sub">{prompts.filter((p) => p.active).length} active</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="check" size={14} /> Provider health
          </h3>
          <div className="acc-kpi-value" style={{ fontSize: 20 }}>
            {providers.filter((p) => p.active).length}/{providers.length || '–'}
          </div>
          <div className="acc-kpi-sub">active providers</div>
        </div>
      </div>
      <div className="acc-grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Providers</h3>
          {providers.length === 0 && (
            <p className="acc-muted">No provider data (requires AI_PROVIDER_MANAGE or AI_MODEL_READ).</p>
          )}
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
            {providers.map((p) => (
              <li key={p.id}>
                {p.name}{' '}
                <span className="acc-muted">
                  · {p.model ?? 'no model'} · {p.active ? 'active' : 'inactive'}
                  {p.current ? ' · selected' : ''}
                </span>
                {p.warning && (
                  <div>
                    <span className="badge rejected">⚠ {p.warning}</span>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <p style={{ marginBottom: 0 }}>
            <Link className="link-btn" to="/admin/providers">
              Manage providers →
            </Link>
          </p>
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Prompts & regression</h3>
          {prompts.length === 0 && <p className="acc-muted">No prompt data (requires AI_PROMPT_MANAGE).</p>}
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
            {prompts.slice(0, 10).map((p) => (
              <li key={p.id}>
                {p.name}{' '}
                <span className="acc-muted">
                  · v{p.version}
                  {p.active ? ' · active' : ''}
                </span>
              </li>
            ))}
          </ul>
          {aiModels && (
            <p className="acc-muted">
              Default model: {aiModels.defaultModel} · {aiModels.models.length} models available
            </p>
          )}
          <div className="row">
            <Link className="link-btn" to="/admin/prompts">
              Prompt versions →
            </Link>
            <Link className="link-btn" to="/admin/evaluations">
              Regression & tests →
            </Link>
          </div>
        </div>
      </div>
      <p className="acc-why">
        AI configuration stays on its dedicated pages (enforced by AI_PROVIDER_MANAGE / AI_PROMPT_MANAGE /
        AI_EVALUATION_RUN). This tab summarises the state for administrators.
      </p>
    </>
  )
}

/* ============================== SYSTEM ============================== */

function SystemTab({
  consent,
  onConsent,
  saving,
  setSaving,
  notify,
}: {
  consent: AiConsent | null
  onConsent: (c: AiConsent) => void
  saving: boolean
  setSaving: (b: boolean) => void
  notify: (msg: string, kind?: 'success' | 'error' | 'info') => void
}) {
  const toggle = async () => {
    if (!consent || saving) return
    setSaving(true)
    try {
      const updated = await api.updateAiConsent(!consent.externalAiConsent)
      onConsent(updated)
      notify('AI consent saved', 'success')
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Saving failed', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="acc-grid-2">
      <div className="card">
        <h3 style={{ marginTop: 0 }}>AI consent (organisation)</h3>
        {!consent && <p className="acc-muted">No consent data (requires CONSENT_READ).</p>}
        {consent && (
          <>
            <p>
              <span className={`badge ${consent.externalAiConsent ? 'approved' : 'pending'}`}>
                {consent.externalAiConsent ? 'External AI approved' : 'Local / mock only'}
              </span>
            </p>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
              <input
                type="checkbox"
                checked={consent.externalAiConsent}
                onChange={() => void toggle()}
                disabled={saving}
                style={{ width: 20, height: 20 }}
              />
              Allow processing by external AI providers
            </label>
            <p className="acc-muted">Pseudonymization: {consent.pseudonymizationMode}</p>
            <p className="acc-muted">Data residency: {consent.dataResidencyNote}</p>
            <p>
              <Link className="link-btn" to="/admin/consent">
                Full privacy page →
              </Link>
            </p>
          </>
        )}
      </div>
      <div className="card">
        <h3 style={{ marginTop: 0 }}>System & integrations</h3>
        <p className="acc-muted">
          Personal settings (profile, password) live under Settings for every user. Organisation integrations
          overview requires SETTINGS_READ.
        </p>
        <div className="row">
          <Link className="link-btn" to="/settings">
            Settings →
          </Link>
          <Link className="link-btn" to="/audit">
            Audit Log →
          </Link>
        </div>
        <p className="acc-why">
          Changing consent is enforced by CONSENT_MANAGE and audited. Without consent, the local mock provider
          stays active and no data leaves the organisation.
        </p>
      </div>
    </div>
  )
}

/* ============================== SECURITY ============================== */

function SecurityTab({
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
            <Icon name="shield" size={14} /> Active admins
          </h3>
          <div className="acc-kpi-value">{activeAdmins.length}</div>
          <div className="acc-kpi-sub">{admins.length - activeAdmins.length} disabled admin accounts</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="x" size={14} /> Disabled accounts
          </h3>
          <div className="acc-kpi-value">{disabled.length}</div>
          <div className="acc-kpi-sub">cannot authenticate</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="edit" size={14} /> Custom overrides
          </h3>
          <div className="acc-kpi-value">{overview?.customOverrides ?? 0}</div>
          <div className="acc-kpi-sub">{withOverrides.length} users deviate</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="audit" size={14} /> Sensitive permissions
          </h3>
          <div className="acc-kpi-value">{dangerousKeys.size}</div>
          <div className="acc-kpi-sub">require USER_ROLE_ASSIGN</div>
        </div>
      </div>

      {activeAdmins.length <= 1 && (
        <div className="error" role="alert" style={{ marginBottom: 12 }}>
          Only {activeAdmins.length} active admin{activeAdmins.length === 1 ? '' : 's'} — the last active
          admin is protected: their administrative rights cannot all be removed at once.
        </div>
      )}

      <div className="acc-grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Who holds sensitive access (enabled users)</h3>
          {dangerousHolders.map((row) => (
            <details key={row.key} className="acc-expand">
              <summary>
                <RiskBadge risk="HIGH" /> <b>{row.key}</b>{' '}
                <span className="acc-muted">{row.holders.length} holders ▸</span>
              </summary>
              <div className="acc-expand-body">
                {row.holders.length === 0 && <p className="acc-muted">Nobody currently holds this.</p>}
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
          <h3 style={{ marginTop: 0 }}>Protective controls (always on, server-side)</h3>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
            <li>
              <b>Last-admin protection</b> — the final active ADMIN cannot lose all of USER_READ / USER_UPDATE
              / USER_ROLE_ASSIGN.
            </li>
            <li>
              <b>No self-edit of own permissions</b> — admins cannot change their own overrides (400).
            </li>
            <li>
              <b>Sensitive grants need USER_ROLE_ASSIGN</b> — otherwise 403, even with USER_UPDATE.
            </li>
            <li>
              <b>Cross-organisation isolation</b> — foreign user IDs return 404, never data.
            </li>
            <li>
              <b>Full audit trail</b> — every grant, revoke, role change, activation and password reset is
              logged with actor and timestamp.
            </li>
            <li>
              <b>Disabled accounts</b> — {disabled.length} currently disabled (
              {disabled
                .slice(0, 5)
                .map((u) => u.username)
                .join(', ') || 'none'}
              ).
            </li>
          </ul>
          <h3>Users deviating from their role ({withOverrides.length})</h3>
          {withOverrides.length === 0 && (
            <p className="acc-muted">All users currently match their role defaults.</p>
          )}
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
            {withOverrides.slice(0, 10).map((u) => (
              <li key={u.id}>
                {u.displayName}{' '}
                <span className="acc-muted">
                  ({u.username} · {u.role} · +{u.customOverrideCount})
                </span>{' '}
                <Link className="link-btn" to={`/admin/users/${u.id}/permissions`}>
                  review →
                </Link>
              </li>
            ))}
          </ul>
          {withOverrides.length > 10 && <p className="acc-muted">+ {withOverrides.length - 10} more.</p>}
        </div>
      </div>
    </>
  )
}

/* ---------- contact type (kept for admin update payloads) ---------- */
export type { UserContact }
