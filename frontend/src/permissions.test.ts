import { describe, expect, it } from 'vitest'
import {
  categoryMeta,
  detailFromCatalog,
  diffChanges,
  draftFromDetail,
  effectiveOf,
  filterPermissions,
  groupByCategory,
  sourceInfo,
} from './permissions'
import type { PermissionCatalogEntry, PermissionDetailEntry } from './types'

const catalog: PermissionCatalogEntry[] = [
  {
    key: 'PATIENT_READ',
    category: 'PATIENTS',
    categoryLabel: 'Patients',
    label: 'Patient lesen',
    description: 'Lesen',
    dangerous: false,
  },
  {
    key: 'AI_PROVIDER_MANAGE',
    category: 'AI',
    categoryLabel: 'AI',
    label: 'Provider',
    description: 'KI Provider verwalten',
    dangerous: true,
  },
  {
    key: 'PATIENT_CREATE',
    category: 'PATIENTS',
    categoryLabel: 'Patients',
    label: 'Patient erstellen',
    description: 'Anlegen',
    dangerous: false,
  },
]

const entry = (key: string, partial: Partial<PermissionDetailEntry> = {}): PermissionDetailEntry => ({
  key,
  category: 'PATIENTS',
  label: key,
  description: '',
  dangerous: false,
  roleGranted: true,
  override: null,
  effective: true,
  source: 'INHERITED_GRANTED',
  ...partial,
})

describe('groupByCategory', () => {
  it('gruppiert in stabiler Kategoriereihenfolge mit Zählern', () => {
    const groups = groupByCategory(
      detailFromCatalog(catalog, new Set(['PATIENT_READ', 'AI_PROVIDER_MANAGE'])),
    )
    expect(groups.map((g) => g.meta.key)).toEqual(['PATIENTS', 'AI'])
    expect(groups[0]).toMatchObject({ enabled: 1, total: 2 })
    expect(groups[1]).toMatchObject({ enabled: 1, total: 1 })
  })

  it('unbekannte Kategorie fällt ans Ende', () => {
    expect(categoryMeta('NEU').order).toBe(99)
    expect(categoryMeta('AI').label).toBe('AI')
  })
})

describe('filterPermissions', () => {
  it('findet per Key, Label und Beschreibung (case-insensitiv)', () => {
    expect(filterPermissions(catalog, 'AI').map((c) => c.key)).toEqual(['AI_PROVIDER_MANAGE'])
    expect(filterPermissions(catalog, 'patient').map((c) => c.key)).toEqual([
      'PATIENT_READ',
      'PATIENT_CREATE',
    ])
    expect(filterPermissions(catalog, 'provider verwalten')).toHaveLength(1)
    expect(filterPermissions(catalog, '  ')).toHaveLength(3)
    expect(filterPermissions(catalog, 'xyz')).toHaveLength(0)
  })
})

describe('draft & effective', () => {
  const detail = [
    entry('A', { roleGranted: true }),
    entry('B', { roleGranted: false, override: true, effective: true, source: 'OVERRIDE_GRANTED' }),
    entry('C', { roleGranted: true, override: false, effective: false, source: 'OVERRIDE_DENIED' }),
  ]

  it('draftFromDetail enthält nur Overrides', () => {
    expect(draftFromDetail(detail)).toEqual({ B: true, C: false })
  })

  it('effectiveOf überlagert Rolle mit Draft (vollständige Override-Map)', () => {
    const eff = effectiveOf(detail, { A: false, B: true, C: false })
    expect(eff.get('A')).toBe(false)
    expect(eff.get('B')).toBe(true)
    expect(eff.get('C')).toBe(false)
  })
})

describe('diffChanges', () => {
  const detail = [
    entry('GRANT_ME', { roleGranted: false, effective: false, source: 'INHERITED_DENIED' }),
    entry('DENY_ME', { roleGranted: true, effective: true, source: 'INHERITED_GRANTED' }),
    entry('KEEP', { roleGranted: true, effective: true, source: 'INHERITED_GRANTED' }),
  ]

  it('meldet Grant und Deny nach effektiver Änderung', () => {
    const diff = diffChanges(detail, { GRANT_ME: true, DENY_ME: false })
    expect(diff.added.map((c) => c.key)).toEqual(['GRANT_ME'])
    expect(diff.removed.map((c) => c.key)).toEqual(['DENY_ME'])
  })

  it('gelöschtes Deny-Override zählt als added (Vererbung)', () => {
    const withDeny = [
      entry('X', {
        roleGranted: true,
        override: false,
        effective: false,
        source: 'OVERRIDE_DENIED',
      }),
    ]
    expect(diffChanges(withDeny, {}).added.map((c) => c.key)).toEqual(['X'])
  })

  it('ohne Änderung ist der Diff leer', () => {
    expect(diffChanges(detail, {})).toEqual({ added: [], removed: [] })
  })

  it('dangerous-Flag wird übernommen', () => {
    const det = [entry('AUDIT_READ', { roleGranted: false, dangerous: true })]
    const diff = diffChanges(det, { AUDIT_READ: true })
    expect(diff.added[0]).toMatchObject({ key: 'AUDIT_READ', dangerous: true })
  })
})

describe('sourceInfo', () => {
  it('unterscheidet Granted, Denied und Inherited', () => {
    expect(sourceInfo('OVERRIDE_GRANTED')).toMatchObject({ badge: 'Granted', tone: 'granted' })
    expect(sourceInfo('OVERRIDE_DENIED')).toMatchObject({ badge: 'Denied', tone: 'denied' })
    expect(sourceInfo('INHERITED_GRANTED')).toMatchObject({ badge: 'Inherited', tone: 'inherited' })
    expect(sourceInfo('INHERITED_DENIED')).toMatchObject({ badge: 'Not granted' })
  })
})

describe('detailFromCatalog', () => {
  it('baut Rollen-Matrix-Einträge ohne Overrides', () => {
    const detail = detailFromCatalog(catalog, new Set(['PATIENT_READ']))
    expect(detail).toHaveLength(3)
    expect(detail[0]).toMatchObject({
      key: 'PATIENT_READ',
      override: null,
      effective: true,
      source: 'INHERITED_GRANTED',
    })
    expect(detail[1]).toMatchObject({ key: 'AI_PROVIDER_MANAGE', source: 'INHERITED_DENIED' })
  })
})
