import { Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { defineAbilitiesFor } from './abilities'
import { roleLabel } from './api'
import { useAuth } from './auth'
import Admin from './pages/Admin'
import AuditLog from './pages/AuditLog'
import Dashboard from './pages/Dashboard'
import Login from './pages/Login'
import PatientDetail from './pages/PatientDetail'
import Patients from './pages/Patients'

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

  const navItems = [{ to: '/', label: 'Dashboard' }]
  navItems.push({ to: '/patients', label: 'Patienten' })
  if (canReadAudit) navItems.push({ to: '/audit', label: 'Audit Log' })
  if (canManageAdmin) navItems.push({ to: '/admin', label: 'Admin' })

  return (
    <>
      <header className="topbar">
        <div>
          <span className="brand">JT Health</span>
          <span className="role">{roleLabel(user.role)}</span>
        </div>
        <div className="userbox">
          <span>
            {user.displayName} · {user.organisation}
          </span>
          <button className="secondary" onClick={() => void logout()} disabled={loggingOut}>
            {loggingOut ? 'Abmelden …' : 'Abmelden'}
          </button>
        </div>
      </header>
      {logoutError && (
        <div className="error" role="alert">
          {logoutError} Die Sitzung konnte nicht serverseitig beendet werden.
          <button className="secondary" style={{ marginLeft: 12 }} onClick={() => void logout()}>
            Erneut versuchen
          </button>
        </div>
      )}
      <div className="layout">
        <nav className="nav">
          {navItems.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to === '/'}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/patients" element={<Patients />} />
          <Route path="/patients/:id" element={<PatientDetail />} />
          {canReadAudit && <Route path="/audit" element={<AuditLog />} />}
          {canManageAdmin && <Route path="/admin" element={<Admin />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </>
  )
}
