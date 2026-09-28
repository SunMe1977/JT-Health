import { describe, expect, it } from 'vitest'
import { APP_SHORTCUTS, buildNavSections, buildNavSectionsFromPermissions } from './appNav'

describe('buildNavSections', () => {
  it('ADMIN sieht Audit Log und alle Admin-Unterpunkte', () => {
    const sections = buildNavSections(true, true)
    const admin = sections.find((s) => s.title === 'Administration')
    const labels = admin?.items.flatMap((i) => [i.label, ...(i.children ?? []).map((c) => c.label)])
    expect(labels).toEqual(
      expect.arrayContaining([
        'Audit Log',
        'Admin',
        'Benutzer',
        'Prompt-Versionen',
        'AI-Provider',
        'Datenschutz',
        'Regression & Tests',
        'Einstellungen',
      ]),
    )
    expect(labels).not.toContain('Aktivitäten')
  })

  it('THERAPIST sieht Aktivitäten statt Audit/Admin', () => {
    const sections = buildNavSections(false, true)
    const admin = sections.find((s) => s.title === 'Administration')
    const labels = admin?.items.map((i) => i.label)
    expect(labels).toEqual(['Aktivitäten', 'Einstellungen'])
  })

  it('ohne Activity-Recht bleibt nur Einstellungen', () => {
    const sections = buildNavSections(false, false)
    const admin = sections.find((s) => s.title === 'Administration')
    expect(admin?.items.map((i) => i.label)).toEqual(['Einstellungen'])
  })

  it('Workspace ist für alle Rollen identisch', () => {
    for (const [admin, activity] of [
      [true, true],
      [false, true],
      [false, false],
    ] as const) {
      const workspace = buildNavSections(admin, activity).find((s) => s.title === 'Workspace')
      expect(workspace?.items.map((i) => i.to)).toEqual([
        '/',
        '/work',
        '/patients',
        '/appointments',
        '/documents',
      ])
    }
  })
})

describe('APP_SHORTCUTS', () => {
  it('enthält stabile Command-Palette- und Navigationskürzel', () => {
    const keys = APP_SHORTCUTS.map((s) => `${s.meta ? 'meta+' : ''}${s.shift ? 'shift+' : ''}${s.key}`)
    expect(keys).toEqual(
      expect.arrayContaining(['meta+k', 'meta+/', 'meta+shift+d', 'meta+shift+p', 'meta+shift+t']),
    )
    expect(APP_SHORTCUTS).toHaveLength(7)
  })
})

describe('buildNavSectionsFromPermissions', () => {
  const adminPerms = {
    canReadAudit: true,
    canReadUsers: true,
    canManageAiProviders: true,
    canManageAiPrompts: true,
    canReadActivity: true,
    canReadConsent: true,
    canRunEvaluations: true,
    isAdmin: true,
  }
  it('ohne AUDIT_READ kein Audit Log', () => {
    const sections = buildNavSectionsFromPermissions({ ...adminPerms, canReadAudit: false })
    const labels = sections
      .find((s) => s.title === 'Administration')
      ?.items.flatMap((i) => [i.label, ...(i.children ?? []).map((c) => c.label)])
    expect(labels).not.toContain('Audit Log')
    expect(labels).toContain('Benutzer')
  })
  it('ohne USER_READ keine Benutzerverwaltung', () => {
    const sections = buildNavSectionsFromPermissions({ ...adminPerms, canReadUsers: false })
    const labels = sections
      .find((s) => s.title === 'Administration')
      ?.items.flatMap((i) => [i.label, ...(i.children ?? []).map((c) => c.label)])
    expect(labels).not.toContain('Benutzer')
  })
  it('ohne AI_PROVIDER_MANAGE keine AI-Provider', () => {
    const sections = buildNavSectionsFromPermissions({ ...adminPerms, canManageAiProviders: false })
    const labels = sections
      .find((s) => s.title === 'Administration')
      ?.items.flatMap((i) => [i.label, ...(i.children ?? []).map((c) => c.label)])
    expect(labels).not.toContain('AI-Provider')
    expect(labels).toContain('Prompt-Versionen')
  })
  it('ohne AI_PROMPT_MANAGE keine Prompt-Verwaltung', () => {
    const sections = buildNavSectionsFromPermissions({ ...adminPerms, canManageAiPrompts: false })
    const labels = sections
      .find((s) => s.title === 'Administration')
      ?.items.flatMap((i) => [i.label, ...(i.children ?? []).map((c) => c.label)])
    expect(labels).not.toContain('Prompt-Versionen')
  })
})
