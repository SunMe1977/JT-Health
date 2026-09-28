import type { IconName } from './ui'
import type { PermissionCatalogEntry, PermissionDetailEntry, PermissionSource, Role } from './types'
import { t } from './i18n'

/**
 * Zentrales UI-Modul für Permissions (Darstellung only, keine Security-Logik).
 *
 * Quelle: Backend-Katalog (`GET /api/admin/permissions/catalog`) für Keys,
 * Kategorien, Labels, Beschreibungen und dangerous-Flags. Dieses Modul fügt
 * nur Präsentations-Metadaten (Icons, Reihenfolge) und reine Helper
 * (Gruppieren, Suchen, Diff) hinzu. Effektive Rechte berechnet ausschließlich
 * das Backend (`PermissionService` + Overrides).
 */

export interface CategoryMeta {
  key: string
  label: string
  icon: IconName
  order: number
}

export const CATEGORY_ORDER: CategoryMeta[] = [
  { key: 'PATIENTS', label: 'Patients', icon: 'users', order: 0 },
  { key: 'DOCUMENTATION', label: 'Documentation', icon: 'doc', order: 1 },
  { key: 'NOTES', label: 'Notes', icon: 'edit', order: 2 },
  { key: 'APPOINTMENTS', label: 'Appointments', icon: 'calendar', order: 3 },
  { key: 'COMMUNICATION', label: 'Communication', icon: 'chat', order: 4 },
  { key: 'AI', label: 'AI', icon: 'sparkles', order: 5 },
  { key: 'USERS', label: 'Users', icon: 'shield', order: 6 },
  { key: 'AUDIT', label: 'Audit', icon: 'audit', order: 7 },
  { key: 'CONSENT', label: 'Consent', icon: 'approval', order: 8 },
  { key: 'SETTINGS', label: 'Settings', icon: 'gear', order: 9 },
]

const categoryMetaByKey = new Map(CATEGORY_ORDER.map((c) => [c.key, c]))

export function categoryMeta(key: string): CategoryMeta {
  const base = categoryMetaByKey.get(key) ?? { key, label: key, icon: 'shield' as IconName, order: 99 }
  const label = t(`cat.${key}`)
  return { ...base, label: label === `cat.${key}` ? base.label : label }
}

/** Herkunft → Anzeige (Badge-Text + Ton). */
export function sourceInfo(source: PermissionSource): {
  badge: string
  tone: 'granted' | 'denied' | 'inherited'
  origin: string
} {
  switch (source) {
    case 'OVERRIDE_GRANTED':
      return { badge: 'Granted', tone: 'granted', origin: 'Explicit override' }
    case 'OVERRIDE_DENIED':
      return { badge: 'Denied', tone: 'denied', origin: 'Explicitly denied' }
    case 'INHERITED_GRANTED':
      return { badge: 'Inherited', tone: 'inherited', origin: 'Inherited from role' }
    case 'INHERITED_DENIED':
      return { badge: 'Not granted', tone: 'denied', origin: 'Not in role' }
  }
}

export function roleLabel(role: Role): string {
  return role === 'ADMIN' ? 'ADMIN' : role === 'THERAPIST' ? 'THERAPIST' : 'MITARBEITER'
}

export interface CategoryGroup<T extends { category: string }> {
  meta: CategoryMeta
  entries: T[]
  enabled: number
  total: number
}

/** Gruppiert Einträge nach Kategorie (stabile Kategoriereihenfolge). */
export function groupByCategory<T extends { category: string; effective?: boolean; key: string }>(
  entries: T[],
): CategoryGroup<T>[] {
  const byKey = new Map<string, T[]>()
  for (const e of entries) {
    const list = byKey.get(e.category) ?? []
    list.push(e)
    byKey.set(e.category, list)
  }
  return [...byKey.entries()]
    .map(([key, list]) => ({
      meta: categoryMeta(key),
      entries: [...list].sort((a, b) => a.key.localeCompare(b.key)),
      enabled: list.filter((e) => e.effective !== false).length,
      total: list.length,
    }))
    .sort((a, b) => a.meta.order - b.meta.order)
}

/** Volltextsuche über Key, Label und Beschreibung (case-insensitiv). */
export function filterPermissions<T extends { key: string; label: string; description: string }>(
  entries: T[],
  query: string,
): T[] {
  const q = query.trim().toLowerCase()
  if (!q) return entries
  return entries.filter(
    (e) =>
      e.key.toLowerCase().includes(q) ||
      e.label.toLowerCase().includes(q) ||
      e.description.toLowerCase().includes(q),
  )
}

/** Aktueller Override-Stand aus Detail-Einträgen (für Edit-Drafts). */
export function draftFromDetail(detail: PermissionDetailEntry[]): Record<string, boolean> {
  const draft: Record<string, boolean> = {}
  for (const p of detail) {
    if (p.override != null) draft[p.key] = p.override
  }
  return draft
}

/** Effektiver Zustand eines Drafts (Rolle + Draft-Overrides). */
export function effectiveOf(
  detail: PermissionDetailEntry[],
  draft: Record<string, boolean>,
): Map<string, boolean> {
  const result = new Map<string, boolean>()
  for (const p of detail) {
    result.set(p.key, draft[p.key] ?? p.roleGranted)
  }
  return result
}

export interface PermissionChange {
  key: string
  dangerous: boolean
}

/**
 * Diff zwischen gespeichertem Stand und Draft für die Change Summary.
 * Gezählt wird die effektive Änderung (nicht die Override-Mechanik):
 * - added: nachher effektiv gewährt (Grant oder Deny-Override gelöscht)
 * - removed: nachher effektiv entzogen (Deny oder Grant-Override gelöscht)
 */
export function diffChanges(
  detail: PermissionDetailEntry[],
  draft: Record<string, boolean>,
): { added: PermissionChange[]; removed: PermissionChange[] } {
  const saved = draftFromDetail(detail)
  const added: PermissionChange[] = []
  const removed: PermissionChange[] = []
  const metaOf = new Map(detail.map((p) => [p.key, p]))
  const keys = new Set([...Object.keys(saved), ...Object.keys(draft)])
  for (const key of keys) {
    const meta = metaOf.get(key)
    if (!meta) continue
    const effectiveBefore = saved[key] ?? meta.roleGranted
    const effectiveAfter = draft[key] ?? meta.roleGranted
    if (effectiveBefore === effectiveAfter) continue
    ;(effectiveAfter ? added : removed).push({ key, dangerous: meta.dangerous })
  }
  const sort = (a: PermissionChange, b: PermissionChange) => a.key.localeCompare(b.key)
  added.sort(sort)
  removed.sort(sort)
  return { added, removed }
}

/** Katalog-Einträge als Detail-Hülle (für Rollen-Matrix-Ansicht). */
export function detailFromCatalog(
  catalog: PermissionCatalogEntry[],
  grantedKeys: Set<string>,
): PermissionDetailEntry[] {
  return catalog.map((c) => ({
    key: c.key,
    category: c.category,
    label: c.label,
    description: c.description,
    dangerous: c.dangerous,
    roleGranted: grantedKeys.has(c.key),
    override: null,
    effective: grantedKeys.has(c.key),
    source: (grantedKeys.has(c.key) ? 'INHERITED_GRANTED' : 'INHERITED_DENIED') as PermissionSource,
  }))
}

export function formatDateTime(value: string | null): string {
  if (!value) return '–'
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return '–'
  return d.toLocaleString('de-AT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}
