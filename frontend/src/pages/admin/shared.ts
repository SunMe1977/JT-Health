import { categoryMeta } from '../../permissions'

/**
 * Enterprise Admin Control Center.
 *
 * Display-only console over the existing authorization model (roles,
 * permissions, overrides, audit, AI + system config). All enforcement stays
 * server-side: every mutation uses the existing admin endpoints (USER_READ /
 * USER_CREATE / USER_UPDATE / USER_ROLE_ASSIGN / ...), the backend re-checks
 * each request and returns 403/400 where applicable.
 */

export type TabId =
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

export const TABS: { id: TabId; label: string }[] = [
  { id: 'overview', label: 'Übersicht' },
  { id: 'users', label: 'Benutzer' },
  { id: 'roles', label: 'Rollen' },
  { id: 'permissions', label: 'Berechtigungen' },
  { id: 'groups', label: 'Gruppen' },
  { id: 'matrix', label: 'Matrix & Zuordnung' },
  { id: 'effective', label: 'Effektiver Zugang' },
  { id: 'audit', label: 'Audit Log' },
  { id: 'ai', label: 'KI-Konfiguration' },
  { id: 'system', label: 'System' },
  { id: 'security', label: 'Sicherheit' },
]

export type Risk = 'HIGH' | 'MEDIUM' | 'LOW'

export const SENSITIVE_CATEGORIES = new Set(['USERS', 'AUDIT', 'AI', 'CONSENT', 'SETTINGS'])

export function riskOf(entry: { dangerous: boolean; category: string }): Risk {
  if (entry.dangerous) return 'HIGH'
  if (SENSITIVE_CATEGORIES.has(entry.category)) return 'MEDIUM'
  return 'LOW'
}

export function riskText(risk: Risk): string {
  if (risk === 'HIGH') return 'Hoch — sensibler Zugriff, Änderungen brauchen besondere Sorgfalt'
  if (risk === 'MEDIUM') return 'Mittel — administrativer oder KI-bezogener Zugriff'
  return 'Niedrig — alltäglicher klinischer oder organisatorischer Zugriff'
}

/** Plain-language modules derived from permission categories. */
export function moduleLabel(category: string): string {
  const meta = categoryMeta(category)
  return meta.label
}

export function whyText(p: {
  effective: boolean
  roleGranted: boolean
  override: boolean | null
  source: string
}): string {
  if (p.override === true)
    return p.roleGranted
      ? 'Gewährt — in der Rolle enthalten, durch individuellen Override bestätigt'
      : 'Gewährt — individueller Override ergänzt Zugriff, den die Rolle nicht enthält'
  if (p.override === false)
    return p.roleGranted
      ? 'Entzogen — individueller Override entfernt Zugriff, den die Rolle gewähren würde'
      : 'Entzogen — weder Rolle noch Override gewähren Zugriff'
  if (p.effective) return 'Gewährt — in der zugewiesenen Rolle enthalten'
  return 'Entzogen — in der zugewiesenen Rolle nicht enthalten'
}
