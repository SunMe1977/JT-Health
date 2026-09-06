import { Navigate, NavLink, Route, Routes } from 'react-router-dom'
import { getUser, roleLabel } from './api'
import { useAuth } from './auth'
import Admin from './pages/Admin'
import AuditLog from './pages/AuditLog'
import Dashboard from './pages/Dashboard'
import Login from './pages/Login'
import PatientDetail from './pages/PatientDetail'
import Patients from './pages/Patients'

export default function App() {
  const { user, logout } = useAuth()

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  }

  const navItems = [{ to: '/', label: 'Dashboard' }]
  navItems.push({ to: '/patients', label: 'Patienten' })
  if (user.role !== 'MITARBEITER') navItems.push({ to: '/audit', label: 'Audit Log' })
  if (user.role === 'ADMIN') navItems.push({ to: '/admin', label: 'Admin' })

  const stored = getUser()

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
          <button className="secondary" onClick={logout}>
            Abmelden
          </button>
        </div>
      </header>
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
          {stored && stored.role !== 'MITARBEITER' && <Route path="/audit" element={<AuditLog />} />}
          {stored && stored.role === 'ADMIN' && <Route path="/admin" element={<Admin />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
    </>
  )
}
