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
  const sections: NavSection[] = [
    {
      title: 'Workspace',
      items: [
        { to: '/', label: 'Dashboard', icon: 'home', end: true },
        { to: '/patients', label: 'Patienten', icon: 'users' },
        { to: '/appointments', label: 'Termine', icon: 'calendar' },
        { to: '/documents', label: 'AI Dokumentation', icon: 'doc' },
      ],
    },
  ]
  const adminItems: NavItem[] = []
  if (canManageAdmin) {
    adminItems.push(
      { to: '/audit', label: 'Audit Log', icon: 'audit' },
      {
        to: '/admin/users',
        label: 'Admin',
        icon: 'shield',
        children: [
          { to: '/admin/users', label: 'Benutzer' },
          { to: '/admin/prompts', label: 'Prompt-Versionen' },
          { to: '/admin/providers', label: 'AI-Provider' },
          { to: '/admin/consent', label: 'Datenschutz' },
          { to: '/admin/evaluations', label: 'Regression & Tests' },
        ],
      },
    )
  }
  if (canReadActivity && !canManageAdmin) {
    adminItems.push({ to: '/activity', label: 'Aktivitäten', icon: 'audit' })
  }
  adminItems.push({ to: '/settings', label: 'Einstellungen', icon: 'gear' })
  sections.push({ title: 'Administration', items: adminItems })
  return sections
}
