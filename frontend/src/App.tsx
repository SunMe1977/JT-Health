import { Fragment, Suspense, lazy, useEffect, useRef, useState } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { defineAbilitiesFor } from './abilities'
import { api, roleLabel } from './api'
import { useAuth } from './auth'
import { Avatar, Icon, type IconName } from './ui'
import type { PatientSummary } from './types'
import Forbidden from './pages/Forbidden'
import { Datenschutz, Impressum, LegalLayout } from './pages/Legal'
import Login from './pages/Login'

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
      Bereich wird geladen …
    </div>
  )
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

export default function App() {
  const { user, checking, loggingOut, logoutError, logout } = useAuth()
  const [navCollapsed, setNavCollapsed] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const location = useLocation()

  // Theme pro Benutzer speichern (Light = Standard).
  useEffect(() => {
    if (!user) return
    let saved: string | null = null
    try {
      saved = localStorage.getItem(`jt-health-theme:${user.username}`)
    } catch {
      saved = null
    }
    const next = saved === 'dark' ? 'dark' : 'light'
    setTheme(next)
    document.documentElement.dataset.theme = next
  }, [user])

  const toggleTheme = () => {
    if (!user) return
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark'
      document.documentElement.dataset.theme = next
      try {
        localStorage.setItem(`jt-health-theme:${user.username}`, next)
      } catch {
        /* Storage nicht verfuegbar: Theme gilt nur fuer die Sitzung */
      }
      return next
    })
  }

  if (checking) {
    return (
      <div className="login-wrap">
        <div className="card">
          <h1>JT Health – Demo</h1>
          <p className="muted">Sitzung wird geladen …</p>
        </div>
      </div>
    )
  }

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/impressum" element={<LegalLayout><Impressum /></LegalLayout>} />
        <Route path="/datenschutz" element={<LegalLayout><Datenschutz /></LegalLayout>} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  }

  const ability = defineAbilitiesFor(user)
  const canReadActivity = ability.can('read', 'Activity')
  const canManageAdmin = ability.can('manage', 'Admin')

  const sections: NavSection[] = [
    { title: 'Dashboard', items: [{ to: '/', label: 'Dashboard', icon: 'home', end: true }] },
    {
      title: 'Patienten',
      items: [
        { to: '/patients', label: 'Patienten', icon: 'users' },
        { to: '/appointments', label: 'Termine', icon: 'calendar' },
      ],
    },
    {
      title: 'Dokumentation',
      items: [{ to: '/documents', label: 'AI Dokumentation', icon: 'doc' }],
    },
  ]
  const systemItems: NavItem[] = [{ to: '/settings', label: 'Einstellungen', icon: 'gear' }]
  // Eigene Aktivitaeten gibt es nur fuer THERAPIST/MITARBEITER — ADMIN nutzt
  // dafuer das org-weite Audit Log (Backend laesst ADMIN auf my-activity nicht zu).
  if (canReadActivity && !canManageAdmin) systemItems.push({ to: '/activity', label: 'Aktivitäten', icon: 'audit' })
  if (canManageAdmin) systemItems.push({ to: '/audit', label: 'Audit Log', icon: 'audit' })
  if (canManageAdmin)
    systemItems.push({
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
    })
  sections.push({ title: 'System', items: systemItems })

  return (
    <div className={`shell${navCollapsed ? ' nav-collapsed' : ''}${mobileNavOpen ? ' mobile-nav-open' : ''}`}>
      <aside className="sidebar">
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
            <Avatar name={user.displayName} size={32} />
            <div className="sidebar-user-text">
              <b>{user.displayName}</b>
              <span>
                {roleLabel(user.role)} · {user.organisation}
              </span>
            </div>
          </div>
          <details className="profile-menu">
            <summary>Profil & Konto</summary>
            <div className="muted" style={{ padding: '4px 8px' }}>
              Angemeldet als {user.username} (Rolle: {roleLabel(user.role)})
            </div>
            <Link to="/settings">
              <Icon name="gear" size={13} />
              Einstellungen
            </Link>
          </details>
          <button
            className="secondary"
            aria-label={theme === 'dark' ? 'Zum hellen Design wechseln' : 'Zum dunklen Design wechseln'}
            aria-pressed={theme === 'dark'}
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={15} />
            <span className="nav-label">{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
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
          <GlobalSearch />
          <div className="userbox">
            <span className="role">{roleLabel(user.role)}</span>
            <span className="muted">{user.displayName}</span>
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
          <Suspense fallback={<RouteFallback />}>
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
          </Suspense>
        </div>
      </div>
    </div>
  )
}
