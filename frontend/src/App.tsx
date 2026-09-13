import { Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { defineAbilitiesFor } from './abilities'
import { roleLabel } from './api'
import { useAuth } from './auth'
import Admin from './pages/Admin'
import Appointments from './pages/Appointments'
import AuditLog from './pages/AuditLog'
import Dashboard from './pages/Dashboard'
import Documents from './pages/Documents'
import Login from './pages/Login'
import PatientDetail from './pages/PatientDetail'
import Patients from './pages/Patients'

interface NavItem {
  to: string
  label: string
  end?: boolean
}

interface NavSection {
  title: string
  items: NavItem[]
}

export default function App() {
  const { user, checking, loggingOut, logoutError, logout } = useAuth()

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
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  }

  const ability = defineAbilitiesFor(user)
  const canReadAudit = ability.can('read', 'Audit')
  const canManageAdmin = ability.can('manage', 'Admin')

  const sections: NavSection[] = [
    { title: 'Dashboard', items: [{ to: '/', label: 'Dashboard', end: true }] },
    {
      title: 'Patienten',
      items: [
        { to: '/patients', label: 'Patienten' },
        { to: '/appointments', label: 'Termine' },
      ],
    },
    {
      title: 'Dokumentation',
      items: [{ to: '/documents', label: 'AI Dokumentation' }],
    },
  ]
  const systemItems: NavItem[] = []
  if (canReadAudit) systemItems.push({ to: '/audit', label: 'Audit Log' })
  if (canManageAdmin) systemItems.push({ to: '/admin', label: 'Admin' })
  if (systemItems.length > 0) sections.push({ title: 'System', items: systemItems })

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <span className="brand-mark" aria-hidden="true">
            JT
          </span>
          <div>
            <b>JT Health</b>
            <span>AI Practice Platform</span>
          </div>
        </div>
        <nav>
          {sections.map((section) => (
            <div key={section.title} className="sidebar-section">
              <span>{section.title}</span>
              {section.items.map((item) => (
                <NavLink key={item.to} to={item.to} end={item.end}>
                  {item.label}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="sidebar-user">
            <span aria-hidden="true">👤</span>
            <div>
              <b>{user.displayName}</b>
              <span>
                {roleLabel(user.role)} · {user.organisation}
              </span>
            </div>
          </div>
          <button className="secondary" onClick={() => void logout()} disabled={loggingOut}>
            🚪 {loggingOut ? 'Abmelden …' : 'Abmelden'}
          </button>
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
          <span className="brand">JT Health – Demo</span>
          <div className="userbox">
            <span className="role">{roleLabel(user.role)}</span>
            <span className="muted">{user.displayName}</span>
          </div>
        </header>
        <div className="layout">
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/patients" element={<Patients />} />
            <Route path="/patients/:id" element={<PatientDetail />} />
            <Route path="/appointments" element={<Appointments />} />
            <Route path="/documents" element={<Documents />} />
            {canReadAudit && <Route path="/audit" element={<AuditLog />} />}
            {canManageAdmin && <Route path="/admin" element={<Admin />} />}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </div>
    </div>
  )
}
