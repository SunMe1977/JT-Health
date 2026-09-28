import type { IconName } from './ui'

export interface NavSubItem {
  to: string
  label: string
}

export interface NavItem {
  to: string
  label: string
  icon: IconName
  end?: boolean
  children?: NavSubItem[]
}

export interface NavSection {
  title: string
  items: NavItem[]
}

// Modulweit stabil: ein Inline-Array wuerde pro Render eine neue Referenz
// erzeugen und den Shortcut-Listener bei jedem Render neu registrieren.
export const APP_SHORTCUTS = [
  { key: 'k', meta: true, description: 'Command Palette öffnen', action: () => {}, preventDefault: true },
  { key: '/', meta: true, description: 'Globale Suche fokussieren', action: () => {}, preventDefault: true },
  { key: 'd', meta: true, shift: true, description: 'Dashboard', action: () => {}, preventDefault: true },
  { key: 'p', meta: true, shift: true, description: 'Patienten', action: () => {}, preventDefault: true },
  { key: 't', meta: true, shift: true, description: 'Termine', action: () => {}, preventDefault: true },
  {
    key: 'a',
    meta: true,
    shift: true,
    description: 'AI Dokumentation',
    action: () => {},
    preventDefault: true,
  },
  { key: 's', meta: true, shift: true, description: 'Einstellungen', action: () => {}, preventDefault: true },
]

/** Rollenabhängige Navigation: Admin sieht Audit/Admin-Bereich, sonst Aktivität. */
export function buildNavSections(canManageAdmin: boolean, canReadActivity: boolean): NavSection[] {
  return buildNavSectionsFromPermissions({
    canReadAudit: canManageAdmin,
    canReadUsers: canManageAdmin,
    canManageAiProviders: canManageAdmin,
    canManageAiPrompts: canManageAdmin,
    canReadActivity,
    isAdmin: canManageAdmin,
  })
}

export interface NavPermissions {
  canReadAudit: boolean
  canReadUsers: boolean
  canManageAiProviders: boolean
  canManageAiPrompts: boolean
  canReadActivity: boolean
  canReadConsent?: boolean
  canRunEvaluations?: boolean
  canGovernAi?: boolean
  isAdmin: boolean
}

/**
 * Permission-basierte Navigation (UX-Hiding, kein Enforcement).
 * - kein AUDIT_READ → kein Audit Log
 * - kein USER_READ → keine Benutzerverwaltung
 * - kein AI_PROVIDER_MANAGE → keine AI-Provider
 * - kein AI_PROMPT_MANAGE → keine Prompt-Verwaltung
 */
export function buildNavSectionsFromPermissions(perms: NavPermissions): NavSection[] {
  const sections: NavSection[] = [
    {
      title: 'Workspace',
      items: [
        { to: '/', label: 'Dashboard', icon: 'home', end: true },
        { to: '/work', label: 'My Work', icon: 'check' },
        { to: '/patients', label: 'Patienten', icon: 'users' },
        { to: '/appointments', label: 'Termine', icon: 'calendar' },
        { to: '/documents', label: 'AI Dokumentation', icon: 'doc' },
      ],
    },
  ]
  const adminItems: NavItem[] = []
  const canManageAdmin = perms.isAdmin && perms.canReadUsers
  if (perms.canReadAudit) {
    adminItems.push({ to: '/audit', label: 'Audit Log', icon: 'audit' })
  }
  if (
    perms.canReadUsers ||
    perms.canManageAiPrompts ||
    perms.canManageAiProviders ||
    perms.canGovernAi ||
    perms.canReadAudit
  ) {
    const children: NavSubItem[] = []
    if (perms.canReadUsers) children.push({ to: '/admin/users', label: 'Benutzer' })
    if (perms.canManageAiPrompts) children.push({ to: '/admin/prompts', label: 'Prompt-Versionen' })
    if (perms.canManageAiProviders) children.push({ to: '/admin/providers', label: 'AI-Provider' })
    if (perms.canReadConsent ?? perms.canReadUsers)
      children.push({ to: '/admin/consent', label: 'Datenschutz' })
    if (perms.canRunEvaluations ?? perms.canManageAiPrompts)
      children.push({ to: '/admin/evaluations', label: 'Regression & Tests' })
    const canGovernAi =
      perms.canGovernAi ??
      (perms.canReadAudit ||
        perms.canManageAiProviders ||
        perms.canManageAiPrompts ||
        (perms.canRunEvaluations ?? false))
    if (canGovernAi) children.push({ to: '/admin/ai-governance', label: 'AI-Governance' })
    if (perms.canReadAudit) children.push({ to: '/admin/security', label: 'Security & Audit' })
    if (children.length > 0) {
      adminItems.push({
        to: '/admin/users',
        label: 'Admin',
        icon: 'shield',
        children,
      })
    }
  }
  if (perms.canReadActivity && !canManageAdmin) {
    adminItems.push({ to: '/activity', label: 'Aktivitäten', icon: 'audit' })
  }
  adminItems.push({ to: '/settings', label: 'Einstellungen', icon: 'gear' })
  sections.push({ title: 'Administration', items: adminItems })
  return sections
}
