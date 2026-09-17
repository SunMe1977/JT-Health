import React, { Fragment, Suspense, lazy, useState, useEffect, useRef } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { defineAbilitiesFor } from './abilities'
import { api, roleLabel } from './api'
import { useAuth } from './auth'
import { Avatar, Icon, type IconName } from './ui'
import type { PatientSummary } from './types'
import Forbidden from './pages/Forbidden'
import { Datenschutz, Impressum, LegalLayout } from './pages/Legal'
import Login from './pages/Login'
import { 
  ThemeProvider, useTheme 
} from './hooks/useTheme'
import {
  PageTransition
} from './hooks/useTransitions'
import {
  useKeyboardShortcuts
} from './hooks/useKeyboardShortcuts'
import { 
  CommandPalette 
} from './components/CommandPalette'
import { 
  OnboardingTour, DEFAULT_ONBOARDING_STEPS 
} from './components/OnboardingTour'
import { 
  useEnhancedToast, ToastContainer 
} from './components/EnhancedToast'

// Code-Splitting: schwere Bereiche als eigene Chunks, damit das initiale
// Bundle nur Shell + Login/Login-Check enthaelt. Login/Legal/Forbidden
// bleiben eager (Einstieg bzw. winzig).
const AdminUsers = lazy(() => import('./pages/AdminUsers'))
const AdminPrompts = lazy(() => import('./pages/AdminPrompts'))
const AdminProviders = lazy(() => import('./pages/AdminProviders'))
const AdminConsent = lazy(() => import('./pages/AdminConsent'))
const AdminEvaluations = lazy(() => import('./pages/AdminEvaluations'))
const Appointments = lazy(() => import('./pages/Appointments'))
const AuditLog = lazy(() => import('./pages/AuditLog'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Documents = lazy(() => import('./pages/Documents'))
const MyActivity = lazy(() => import('./pages/MyActivity'))
const PatientDetail = lazy(() => import('./pages/PatientDetail'))
const Patients = lazy(() => import('./pages/Patients'))
const Settings = lazy(() => import('./pages/Settings'))

function RouteFallback() {
  return (
    <div className="card" role="status" aria-label="Bereich wird geladen">
      <div style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px', padding: '24px'}}>
        <div className="skeleton" style={{width: '40px', height: '40px', borderRadius: '50%'}} />
        <p style={{margin: 0, color: 'var(--muted)'}}>Bereich wird geladen …</p>
      </div>
    </div>
  )
}

class RouteErrorBoundary extends React.Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { hasError: boolean; error: Error | null }
> {
  constructor(props: { children: React.ReactNode; fallback: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('Route error:', error, errorInfo)
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback
    }
    return this.props.children
  }
}

interface NavSubItem {
  to: string
  label: string
}

interface NavItem {
  to: string
  label: string
  icon: IconName
  end?: boolean
  children?: NavSubItem[]
}

interface NavSection {
  title: string
  items: NavItem[]
}

function GlobalSearch() {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [hits, setHits] = useState<PatientSummary[]>([])
  const [searching, setSearching] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const seqRef = useRef(0)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open ])

  // Serverseitige Suche (paginiert, max. 6 Treffer); Sequenznummer
  // verwirft ueberholte Antworten bei schneller Eingabe.
  useEffect(() => {
    const needle = query.trim()
    if (needle.length < 2) {
      setHits([])
      setSearching(false)
      return
    }
    const seq = ++seqRef.current
    setSearching(true)
    api
      .patientsPage(0, 6, needle)
      .then((r) => {
        if (seqRef.current === seq) {
          setHits(r.content)
          setSearching(false)
        }
      })
      .catch(() => {
        if (seqRef.current === seq) {
          setHits([])
          setSearching(false)
        }
      })
  }, [query ])

  const needle = query.trim()

  return (
    <div className="topbar-search" ref={boxRef}>
      <label htmlFor="global-search" className="sr-only">
        Schnellsuche
      </label>
      <input
        id="global-search"
        placeholder="Schnellsuche …"
        value={query}
        autoComplete="off"
        onFocus={() => {
          setOpen(true)
        }}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false)
        }}
      />
      {open && needle.length >= 2 && (
        <div className="search-results">
          {searching && <span className="search-foot">Suche …</span>}
          {!searching && hits.length === 0 && (
            <span className="search-foot">Keine Treffer</span>
          )}
          {hits.map((p) => (
            <Link
              key={p.id}
              to={`/patients/${p.id}`}
              onClick={() => {
                setOpen(false)
                setQuery('')
              }}
            >
              {p.firstName} {p.lastName}
            </Link>
          ))}
          <Link
            className="search-foot"
            to="/patients"
            onClick={() => {
              setOpen(false)
              setQuery('')
            }}
          >
            Alle Patienten →
          </Link>
        </div>
      )}
    </div>
  )
}

// Modulweit stabil: ein Inline-Array wuerde pro Render eine neue Referenz
// erzeugen und den Shortcut-Listener bei jedem Render neu registrieren.
const APP_SHORTCUTS = [
  { key: 'k', meta: true, description: 'Command Palette öffnen', action: () => {}, preventDefault: true },
  { key: '/', meta: true, description: 'Globale Suche fokussieren', action: () => {}, preventDefault: true },
  { key: 'd', meta: true, shift: true, description: 'Dashboard', action: () => {}, preventDefault: true },
  { key: 'p', meta: true, shift: true, description: 'Patienten', action: () => {}, preventDefault: true },
  { key: 't', meta: true, shift: true, description: 'Termine', action: () => {}, preventDefault: true },
  { key: 'a', meta: true, shift: true, description: 'AI Dokumentation', action: () => {}, preventDefault: true },
  { key: 's', meta: true, shift: true, description: 'Einstellungen', action: () => {}, preventDefault: true },
]

function AppInner() {
  const { user, loggingOut, logoutError, logout } = useAuth()
  const [navCollapsed, setNavCollapsed] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const location = useLocation()
  const { theme, setTheme } = useTheme()
  const { toasts, dismiss } = useEnhancedToast()

  // Keyboard shortcuts
  useKeyboardShortcuts(APP_SHORTCUTS)

  const u = user!
  const ability = defineAbilitiesFor(u)
  const canReadActivity = ability.can('read', 'Activity')
  const canManageAdmin = ability.can('manage', 'Admin')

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
      }
    )
  }
  if (canReadActivity && !canManageAdmin) {
    adminItems.push({ to: '/activity', label: 'Aktivitäten', icon: 'audit' })
  }
  adminItems.push({ to: '/settings', label: 'Einstellungen', icon: 'gear' })
  sections.push({ title: 'Administration', items: adminItems })

  return (
    <div className={`shell${navCollapsed ? ' nav-collapsed' : ''}${mobileNavOpen ? ' mobile-nav-open' : ''}`}>
      <aside className="sidebar" data-tour="sidebar">
        <div className="sidebar-brand">
          <span className="brand-mark" aria-hidden="true">
            JT
          </span>
          <div className="brand-text">
            <b>JT Health</b>
            <span>AI Practice Platform</span>
          </div>
        </div>
        <nav aria-label="Hauptnavigation">
          {sections.map((section) => (
            <div key={section.title} className="sidebar-section">
              <span aria-hidden="true">{section.title}</span>
              {section.items.map((item) => (
                <Fragment key={item.to}>
                  <NavLink
                    to={item.to}
                    end={item.end}
                    title={item.label}
                    onClick={() => setMobileNavOpen(false)}
                  >
                    <Icon name={item.icon} size={17} />
                    <span className="nav-label">{item.label}</span>
                  </NavLink>
                  {item.children && (
                    <div className="sidebar-sub nav-label">
                      {item.children.map((sub) => (
                        <Link
                          key={sub.to}
                          to={sub.to}
                          title={sub.label}
                          onClick={() => setMobileNavOpen(false)}
                          aria-current={location.pathname === sub.to ? 'page' : undefined}
                          className={location.pathname === sub.to ? 'sub-active' : undefined}
                        >
                          {sub.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </Fragment>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-user">
            <Avatar name={u.displayName} size={32} />
            <div className="sidebar-user-text">
              <b>{u.displayName}</b>
              <span>
                {roleLabel(u.role)} · {u.organisation}
              </span>
            </div>
          </div>
          <details className="profile-menu" data-tour="user-menu">
            <summary>Profil & Konto</summary>
            <div className="muted" style={{ padding: '4px 8px' }}>
              Angemeldet als {u.username} (Rolle: {roleLabel(u.role)})
            </div>
            <Link to="/settings">
              <Icon name="gear" size={13} />
              Einstellungen
            </Link>
          </details>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <button
              className="secondary"
              aria-label={`Aktuell: ${theme === 'system' ? 'System' : theme === 'dark' ? 'Dark' : 'Light'}. Klicken zum Wechseln.`}
              onClick={() => setTheme(theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light')}
              title={`Theme: ${theme === 'light' ? 'Light' : theme === 'dark' ? 'Dark' : 'System'}`}
              data-tour="theme-toggle"
            >
              <Icon name={theme === 'dark' ? 'sun' : theme === 'light' ? 'moon' : 'monitor'} size={15} />
              <span className="nav-label">
                {theme === 'light' ? 'Dark Mode' : theme === 'dark' ? 'System Theme' : 'Light Mode'}
              </span>
            </button>
            <button
              className="secondary"
              aria-label="Abmelden"
              onClick={() => void logout()}
              disabled={loggingOut}
            >
              <Icon name="logout" size={15} />
              <span className="nav-label">{loggingOut ? 'Abmelden …' : 'Abmelden'}</span>
            </button>
          </div>
          <div className="muted" style={{ fontSize: 12, padding: '4px 8px' }}>
            <Link to="/impressum">Impressum</Link> · <Link to="/datenschutz">Datenschutz</Link>
          </div>
          {logoutError && (
            <div className="error" role="alert">
              {logoutError} Die Sitzung konnte nicht serverseitig beendet werden.
              <button className="secondary" style={{ marginLeft: 12 }} onClick={() => void logout()}>
                Erneut versuchen
              </button>
            </div>
          )}
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <button
            className="icon-btn desktop-nav-toggle"
            aria-label={navCollapsed ? 'Navigation einblenden' : 'Navigation ausblenden'}
            onClick={() => setNavCollapsed((v) => !v)}
          >
            <Icon name="menu" size={20} />
          </button>
          <button
            className="icon-btn mobile-nav-toggle"
            aria-label={mobileNavOpen ? 'Navigation schließen' : 'Navigation öffnen'}
            aria-expanded={mobileNavOpen}
            onClick={() => setMobileNavOpen((v) => !v)}
          >
            <Icon name="menu" size={20} />
          </button>
          <span className="brand">JT Health – Demo</span>
          <GlobalSearch data-tour="search" />
          <div className="userbox">
            <span className="role">{roleLabel(u.role)}</span>
            <span className="muted">{u.displayName}</span>
          </div>
        </header>
        {mobileNavOpen && (
          <button
            className="mobile-nav-backdrop"
            aria-label="Navigation schließen"
            onClick={() => setMobileNavOpen(false)}
          />
        )}
        <div className="layout">
            <RouteErrorBoundary fallback={<div className="card error" role="alert">Fehler beim Laden der Seite. <button className="secondary" style={{marginLeft: '12px'}} onClick={() => window.location.reload()}>Neu laden</button></div>}>
            <Suspense fallback={<RouteFallback />}>
            <PageTransition>
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/patients" element={<Patients />} />
              <Route path="/patients/:id" element={<PatientDetail />} />
              <Route path="/appointments" element={<Appointments />} />
              <Route path="/documents" element={<Documents />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/impressum" element={<Impressum />} />
              <Route path="/datenschutz" element={<Datenschutz />} />
              <Route
                path="/audit"
                element={canManageAdmin ? <AuditLog /> : <Forbidden resource="das Audit Log" />}
              />
              <Route
                path="/activity"
                element={
                  canManageAdmin ? (
                    <Navigate to="/audit" replace />
                  ) : canReadActivity ? (
                    <MyActivity />
                  ) : (
                    <Forbidden resource="die Aktivitäten" />
                  )
                }
              />
              <Route
                path="/admin"
                element={
                  canManageAdmin ? (
                    <Navigate to="/admin/users" replace />
                  ) : (
                    <Forbidden resource="den Admin-Bereich" />
                  )
                }
              />
              <Route
                path="/admin/users"
                element={canManageAdmin ? <AdminUsers /> : <Forbidden resource="den Admin-Bereich" />}
              />
              <Route
                path="/admin/prompts"
                element={canManageAdmin ? <AdminPrompts /> : <Forbidden resource="den Admin-Bereich" />}
              />
              <Route
                path="/admin/providers"
                element={canManageAdmin ? <AdminProviders /> : <Forbidden resource="den Admin-Bereich" />}
              />
              <Route
                path="/admin/consent"
                element={canManageAdmin ? <AdminConsent /> : <Forbidden resource="den Admin-Bereich" />}
              />
              <Route
                path="/admin/evaluations"
                element={canManageAdmin ? <AdminEvaluations /> : <Forbidden resource="den Admin-Bereich" />}
              />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
            </PageTransition>
            </Suspense>
            </RouteErrorBoundary>
        </div>
      </div>
      <CommandPalette />
      <OnboardingTour steps={DEFAULT_ONBOARDING_STEPS} autoStart={false} />
      <ToastContainer toasts={toasts} onDismiss={dismiss} />
    </div>
  )
}

export default function App() {
  const { user, checking } = useAuth()

  return (
    <ThemeProvider>
      {checking ? (
        <div className="login-wrap">
          <div className="card">
            <h1>JT Health – Demo</h1>
            <p className="muted">Sitzung wird geladen …</p>
          </div>
        </div>
      ) : !user ? (
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/impressum" element={<LegalLayout><Impressum /></LegalLayout>} />
          <Route path="/datenschutz" element={<LegalLayout><Datenschutz /></LegalLayout>} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      ) : (
        <AppInner />
      )}
    </ThemeProvider>
  )
}
