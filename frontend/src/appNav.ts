import type { IconName } from './ui'
import { t } from './i18n'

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
      title: t('nav.workspace'),
      items: [
        { to: '/', label: t('nav.dashboard'), icon: 'home', end: true },
        { to: '/work', label: t('nav.work'), icon: 'check' },
        { to: '/patients', label: t('nav.patients'), icon: 'users' },
        { to: '/appointments', label: t('nav.appointments'), icon: 'calendar' },
        { to: '/documents', label: t('nav.documents'), icon: 'doc' },
      ],
    },
  ]
  const adminItems: NavItem[] = []
  const canManageAdmin = perms.isAdmin && perms.canReadUsers
  if (perms.canReadAudit) {
    adminItems.push({ to: '/audit', label: t('nav.audit'), icon: 'audit' })
  }
  if (
    perms.canReadUsers ||
    perms.canManageAiPrompts ||
    perms.canManageAiProviders ||
    perms.canGovernAi ||
    perms.canReadAudit
  ) {
    const children: NavSubItem[] = []
    if (perms.canReadUsers) children.push({ to: '/admin/users', label: t('nav.users') })
    if (perms.canManageAiPrompts) children.push({ to: '/admin/prompts', label: t('nav.prompts') })
    if (perms.canManageAiProviders) children.push({ to: '/admin/providers', label: t('nav.providers') })
    if (perms.canReadConsent ?? perms.canReadUsers)
      children.push({ to: '/admin/consent', label: t('nav.consent') })
    if (perms.canRunEvaluations ?? perms.canManageAiPrompts)
      children.push({ to: '/admin/evaluations', label: t('nav.evaluations') })
    const canGovernAi =
      perms.canGovernAi ??
      (perms.canReadAudit ||
        perms.canManageAiProviders ||
        perms.canManageAiPrompts ||
        (perms.canRunEvaluations ?? false))
    if (canGovernAi) children.push({ to: '/admin/ai-governance', label: t('nav.governance') })
    if (perms.canReadAudit) children.push({ to: '/admin/security', label: t('nav.security') })
    if (children.length > 0) {
      adminItems.push({
        to: '/admin/users',
        label: t('nav.adminItem'),
        icon: 'shield',
        children,
      })
    }
  }
  if (perms.canReadActivity && !canManageAdmin) {
    adminItems.push({ to: '/activity', label: t('nav.activity'), icon: 'audit' })
  }
  adminItems.push({ to: '/settings', label: t('nav.settings'), icon: 'gear' })
  sections.push({ title: t('nav.admin'), items: adminItems })
  return sections
}
