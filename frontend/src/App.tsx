import { Fragment, Suspense, lazy, useState } from 'react'
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { defineAbilitiesFor } from './abilities'
import { hasPermission } from './rolePermissions'
import { useAuth } from './auth'
import { Avatar, Icon } from './ui'
import Forbidden from './pages/Forbidden'
import { Datenschutz, Impressum, LegalLayout } from './pages/Legal'
import Login from './pages/Login'
import { ThemeProvider, useTheme } from './hooks/useTheme'
import { PageTransition } from './hooks/useTransitions'
import { useKeyboardShortcuts } from './hooks/useKeyboardShortcuts'
import { CommandPalette } from './components/CommandPalette'
import { OnboardingTour, DEFAULT_ONBOARDING_STEPS } from './components/OnboardingTour'
import { useEnhancedToast, ToastContainer } from './components/EnhancedToast'
import { AppSplash, RouteLoader } from './components/PageLoader'
import { RouteErrorBoundary } from './components/RouteErrorBoundary'
import { GlobalSearch } from './components/GlobalSearch'
import { BuildVersion } from './components/BuildVersion'
import { APP_SHORTCUTS, buildNavSectionsFromPermissions } from './appNav'
import { reportError } from './observability'
import { LANGS, getLang, setLang, t, useT } from './i18n'

// Code-Splitting: schwere Bereiche als eigene Chunks, damit das initiale
// Bundle nur Shell + Login/Login-Check enthaelt. Login/Legal/Forbidden
// bleiben eager (Einstieg bzw. winzig).
// Enterprise Admin Control Center (users, roles, permissions, audit, AI, system, security).
const AdminUsers = lazy(() => import('./pages/AdminControlCenter'))
const AdminPrompts = lazy(() => import('./pages/AdminPrompts'))
const AdminProviders = lazy(() => import('./pages/AdminProviders'))
const AdminConsent = lazy(() => import('./pages/AdminConsent'))
const AdminEvaluations = lazy(() => import('./pages/AdminEvaluations'))
const AiGovernance = lazy(() => import('./pages/AiGovernance'))
const SecurityCenter = lazy(() => import('./pages/SecurityCenter'))
const Appointments = lazy(() => import('./pages/Appointments'))
const AuditLog = lazy(() => import('./pages/AuditLog'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Documents = lazy(() => import('./pages/Documents'))
const MyWork = lazy(() => import('./pages/MyWork'))
const MyActivity = lazy(() => import('./pages/MyActivity'))
const PatientDetail = lazy(() => import('./pages/PatientDetail'))
const Patients = lazy(() => import('./pages/Patients'))
const Settings = lazy(() => import('./pages/Settings'))
const IntegrationStudio = lazy(() => import('./pages/IntegrationStudio'))
const PatientPortal = lazy(() => import('./pages/PatientPortal'))
const PatientSharedReports = lazy(() => import('./pages/PatientSharedReports'))
const UserPermissions = lazy(() => import('./pages/UserPermissions'))

function RouteFallback() {
  return <RouteLoader />
}

function NotFound() {
  useT()
  return (
    <div className="card" role="alert" style={{ maxWidth: 560 }}>
      <h2>{t('app.notFound.title')}</h2>
      <p className="muted" style={{ marginBottom: 12 }}>
        {t('app.notFound.body')}
      </p>
      <Link className="link-btn" to="/">
        {t('app.notFound.home')}
      </Link>
    </div>
  )
}

function AppInner() {
  const { user, loggingOut, logoutError, logout } = useAuth()
  const [navCollapsed, setNavCollapsed] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const location = useLocation()
  const { theme, setTheme } = useTheme()
  const { toasts, dismiss } = useEnhancedToast()

  // Keyboard shortcuts
  useKeyboardShortcuts(APP_SHORTCUTS)
  // Language subscription (nav labels + shell re-render on switch).
  useT()

  const u = user!
  const ability = defineAbilitiesFor(u)
  // UX-Gates aus granularen Backend-Permissions (Backend erzwingt erneut, 403).
  const canReadAudit = hasPermission(u, 'AUDIT_READ')
  const canReadUsers = hasPermission(u, 'USER_READ')
  const canManageAiProviders = hasPermission(u, 'AI_PROVIDER_MANAGE')
  const canManageAiPrompts = hasPermission(u, 'AI_PROMPT_MANAGE')
  const canReadConsent = hasPermission(u, 'CONSENT_READ')
  const canRunEvaluations = hasPermission(u, 'AI_EVALUATION_RUN')
  const canReadActivity = ability.can('read', 'Activity') && hasPermission(u, 'ACTIVITY_READ_SELF')
  const isAdmin = u.role === 'ADMIN'
  // AI Governance: monitoring console for governors (backend enforces per-endpoint, 403).
  const canGovernAi = canReadAudit || canManageAiProviders || canManageAiPrompts || canRunEvaluations

  const sections = buildNavSectionsFromPermissions({
    canReadAudit,
    canReadUsers,
    canManageAiProviders,
    canManageAiPrompts,
    canReadActivity,
    canReadConsent,
    canRunEvaluations,
    canGovernAi,
    isAdmin,
  })

  return (
    <div className={`shell${navCollapsed ? ' nav-collapsed' : ''}${mobileNavOpen ? ' mobile-nav-open' : ''}`}>
      <a className="skip-link" href="#main-content">
        {t('app.skip')}
      </a>
      <aside className="sidebar" data-tour="sidebar">
        <div className="sidebar-brand">
          <span className="brand-mark" aria-hidden="true">
            JT
          </span>
          <div className="brand-text">
            <b>JT Health</b>
            <span>{t('brand.sub')}</span>
          </div>
        </div>
        <nav aria-label="Hauptnavigation">
          {sections.map((section) => (
            <div key={section.title} className="sidebar-section">
              <span className="sidebar-section-title">{section.title}</span>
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
                {t(`role.${u.role}`)} · {u.organisation}
              </span>
            </div>
          </div>
          <details className="profile-menu" data-tour="user-menu">
            <summary>{t('app.profile')}</summary>
            <div className="muted" style={{ padding: '4px 8px' }}>
              {t('app.loggedInAs', { username: u.username, role: t(`role.${u.role}`) })}
            </div>
            <Link to="/settings">
              <Icon name="gear" size={13} />
              {t('nav.settings')}
            </Link>
          </details>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <label htmlFor="language-select" style={{ margin: 0, fontSize: 12, padding: '0 4px' }}>
              {t('app.language')}
            </label>
            <select
              id="language-select"
              value={getLang()}
              onChange={(e) => setLang(e.target.value as Parameters<typeof setLang>[0])}
              aria-label={t('app.language')}
              style={{ minHeight: 36 }}
            >
              {LANGS.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
            <button
              className="secondary"
              aria-label={t('app.theme.current', { theme: t(`app.theme.${theme}`) })}
              onClick={() => setTheme(theme === 'light' ? 'dark' : theme === 'dark' ? 'system' : 'light')}
              title={t('app.theme.title', { theme: t(`app.theme.${theme}`) })}
              data-tour="theme-toggle"
            >
              <Icon name={theme === 'dark' ? 'sun' : theme === 'light' ? 'moon' : 'monitor'} size={15} />
              <span className="nav-label">
                {theme === 'light'
                  ? t('app.theme.toDark')
                  : theme === 'dark'
                    ? t('app.theme.toSystem')
                    : t('app.theme.toLight')}
              </span>
            </button>
            <button
              className="secondary"
              aria-label={t('app.logout')}
              onClick={() => void logout()}
              disabled={loggingOut}
            >
              <Icon name="logout" size={15} />
              <span className="nav-label">{loggingOut ? t('app.loggingOut') : t('app.logout')}</span>
            </button>
          </div>
          <div className="muted" style={{ fontSize: 12, padding: '4px 8px' }}>
            <Link to="/impressum">{t('app.imprint')}</Link> ·{' '}
            <Link to="/datenschutz">{t('nav.consent')}</Link>
          </div>
          {logoutError && (
            <div className="error" role="alert">
              {logoutError} {t('app.sessionEndFailed')}
              <button
                className="secondary"
                style={{ marginLeft: 12 }}
                onClick={() => void logout()}
                disabled={loggingOut}
              >
                {loggingOut ? t('app.loggingOut') : t('shared.retry')}
              </button>
            </div>
          )}
        </div>
      </aside>
      <div className="main">
        <header className="topbar" role="banner">
          <button
            className="icon-btn desktop-nav-toggle"
            aria-label={navCollapsed ? t('app.nav.show') : t('app.nav.hide')}
            onClick={() => setNavCollapsed((v) => !v)}
          >
            <Icon name="menu" size={20} />
          </button>
          <button
            className="icon-btn mobile-nav-toggle"
            aria-label={mobileNavOpen ? t('app.nav.close') : t('app.nav.open')}
            aria-expanded={mobileNavOpen}
            onClick={() => setMobileNavOpen((v) => !v)}
          >
            <Icon name="menu" size={20} />
          </button>
          <span className="brand">JT Health – Demo</span>
          <div data-tour="search" style={{ display: 'contents' }}>
            <GlobalSearch />
          </div>
          <div className="userbox">
            <span className="role">{t(`role.${u.role}`)}</span>
            <span className="muted">{u.displayName}</span>
          </div>
          <BuildVersion />
        </header>
        {mobileNavOpen && (
          <button
            className="mobile-nav-backdrop"
            aria-label="Navigation schließen"
            onClick={() => setMobileNavOpen(false)}
          />
        )}
        <main className="layout" id="main-content" tabIndex={-1}>
          <RouteErrorBoundary
            onError={(error, info) => reportError(error, { componentStack: info.componentStack })}
            fallback={
              <div className="card error" role="alert">
                Fehler beim Laden der Seite.{' '}
                <button
                  className="secondary"
                  style={{ marginLeft: '12px' }}
                  onClick={() => window.location.reload()}
                >
                  Neu laden
                </button>
              </div>
            }
          >
            <Suspense fallback={<RouteFallback />}>
              <PageTransition>
                <Routes>
                  <Route path="/" element={<Dashboard />} />
                  <Route path="/work" element={<MyWork />} />
                  <Route path="/patients" element={<Patients />} />
                  <Route path="/patients/:id" element={<PatientDetail />} />
                  <Route
                    path="/patients/:id/shared"
                    element={
                      hasPermission(user, 'DOCUMENT_READ') ? (
                        <PatientSharedReports />
                      ) : (
                        <Forbidden resource="Patientenunterlagen" />
                      )
                    }
                  />
                  <Route path="/appointments" element={<Appointments />} />
                  <Route path="/documents" element={<Documents />} />
                  <Route path="/settings" element={<Settings />} />
                  <Route
                    path="/integrations"
                    element={
                      hasPermission(user, 'SETTINGS_MANAGE') ? (
                        <IntegrationStudio />
                      ) : (
                        <Forbidden resource="Integrationen" />
                      )
                    }
                  />
                  <Route path="/impressum" element={<Impressum />} />
                  <Route path="/datenschutz" element={<Datenschutz />} />
                  <Route
                    path="/audit"
                    element={canReadAudit ? <AuditLog /> : <Forbidden resource="das Audit Log" />}
                  />
                  <Route
                    path="/activity"
                    element={
                      isAdmin ? (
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
                      canReadUsers ? (
                        <Navigate to="/admin/users" replace />
                      ) : (
                        <Forbidden resource="den Admin-Bereich" />
                      )
                    }
                  />
                  <Route
                    path="/admin/users"
                    element={canReadUsers ? <AdminUsers /> : <Forbidden resource="den Admin-Bereich" />}
                  />
                  <Route
                    path="/admin/users/:id/permissions"
                    element={canReadUsers ? <UserPermissions /> : <Forbidden resource="den Admin-Bereich" />}
                  />
                  <Route
                    path="/admin/prompts"
                    element={
                      canManageAiPrompts ? <AdminPrompts /> : <Forbidden resource="den Admin-Bereich" />
                    }
                  />
                  <Route
                    path="/admin/providers"
                    element={
                      canManageAiProviders ? <AdminProviders /> : <Forbidden resource="den Admin-Bereich" />
                    }
                  />
                  <Route
                    path="/admin/ai-governance"
                    element={canGovernAi ? <AiGovernance /> : <Forbidden resource="den Admin-Bereich" />}
                  />
                  <Route
                    path="/admin/security"
                    element={canReadAudit ? <SecurityCenter /> : <Forbidden resource="den Admin-Bereich" />}
                  />
                  <Route
                    path="/admin/consent"
                    element={canReadConsent ? <AdminConsent /> : <Forbidden resource="den Admin-Bereich" />}
                  />
                  <Route
                    path="/admin/evaluations"
                    element={
                      canRunEvaluations ? <AdminEvaluations /> : <Forbidden resource="den Admin-Bereich" />
                    }
                  />
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </PageTransition>
            </Suspense>
          </RouteErrorBoundary>
        </main>
      </div>
      <CommandPalette />
      <OnboardingTour steps={DEFAULT_ONBOARDING_STEPS} autoStart={false} />
      <ToastContainer toasts={toasts} onDismiss={dismiss} />
    </div>
  )
}

export default function App() {
  const { user, checking } = useAuth()
  const location = useLocation()

  if (location.pathname === '/patient-portal')
    return (
      <ThemeProvider>
        <Suspense fallback={<AppSplash />}>
          <PatientPortal />
        </Suspense>
      </ThemeProvider>
    )

  return (
    <ThemeProvider>
      {checking ? (
        <AppSplash />
      ) : !user ? (
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            path="/impressum"
            element={
              <LegalLayout>
                <Impressum />
              </LegalLayout>
            }
          />
          <Route
            path="/datenschutz"
            element={
              <LegalLayout>
                <Datenschutz />
              </LegalLayout>
            }
          />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      ) : (
        <AppInner />
      )}
    </ThemeProvider>
  )
}
