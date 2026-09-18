import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'

export default function Login() {
  const navigate = useNavigate()
  const { login } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const loginResponse = await api.login(username, password)
      login(loginResponse)
      navigate('/', { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Login fehlgeschlagen')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-wrap">
      <div className="card">
        <h1>JT Health – Demo</h1>
        <p className="muted">Melde dich mit deinen Zugangsdaten an.</p>
        <form onSubmit={submit}>
          <label htmlFor="username">Benutzername</label>
          <input id="username" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
          <label htmlFor="password">Passwort</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {error && (
            <div className="error" role="alert">
              {error}
            </div>
          )}
          <div style={{ marginTop: 18 }}>
            <button type="submit" disabled={busy}>
              {busy ? 'Anmelden …' : 'Anmelden'}
            </button>
          </div>
        </form>
        <p className="muted" style={{ marginTop: 16, marginBottom: 0, fontSize: 13 }}>
          <Link to="/impressum">Impressum</Link> · <Link to="/datenschutz">Datenschutz</Link>
        </p>
      </div>
    </div>
  )
}
