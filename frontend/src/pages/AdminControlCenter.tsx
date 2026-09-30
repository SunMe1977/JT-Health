import { useEffect, useMemo, useState } from 'react'
import { api } from '../api'
import { useAuth } from '../auth'
import { hasPermission } from '../rolePermissions'
import { ErrorPanel, Icon, Skeleton, useToast } from '../ui'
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

import { TabId, TABS } from './admin/shared'
import { OverviewTab } from './admin/OverviewTab'
import { UsersTab } from './admin/UsersTab'
import { RolesTab } from './admin/RolesTab'
import { PermissionsTab } from './admin/PermissionsTab'
import { GroupsTab } from './admin/GroupsTab'
import { MatrixTab } from './admin/MatrixTab'
import { EffectiveTab } from './admin/EffectiveTab'
import { AuditTab } from './admin/AuditTab'
import { AiTab } from './admin/AiTab'
import { SystemTab } from './admin/SystemTab'
import { SecurityTab } from './admin/SecurityTab'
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
      notify(e instanceof Error ? e.message : 'Zugangsdetails konnten nicht geladen werden', 'error')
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
      notify(`Zugangsdetails für ${loaded.length} Benutzer geladen`, 'success')
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Massenvorgang fehlgeschlagen', 'error')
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
                ? 'Individueller Override'
                : p.override === true
                  ? 'Rolle + Override'
                  : `Rolle ${u.role}`
            map.get(p.key)?.push({ user: u, via, exact: true })
          }
        }
      } else {
        const granted = roleMap.get(u.role)
        for (const c of catalog) {
          if (granted?.has(c.key))
            map.get(c.key)?.push({ user: u, via: `Rolle ${u.role} (geschätzt)`, exact: false })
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

  if (loading) return <Skeleton lines={8} label="Admin Control Center wird geladen" />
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
          <Icon name="shield" /> Benutzer, Rollen &amp; Berechtigungen
        </h2>
        <p className="acc-muted" style={{ margin: '0 0 4px' }}>
          Enterprise-Berechtigungskonsole — wer darf worauf zugreifen, und warum. Alle Änderungen werden
          serverseitig erzwungen und auditiert; diese Ansicht erklärt das Modell in klarer Sprache.
        </p>
        <div className="acc-chips" aria-label="Environment">
          <span className="acc-chip">{users.length} Benutzer</span>
          <span className="acc-chip">{roles.length} Rollen</span>
          <span className="acc-chip">{catalog.length} Berechtigungen</span>
          {overview && <span className="acc-chip-warn acc-chip">{overview.customOverrides} Overrides</span>}
          <span className="acc-chip-neutral acc-chip">
            Flaches Rollenmodell (keine Vererbung) + Overrides pro Benutzer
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

export type { UserContact }
