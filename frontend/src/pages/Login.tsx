import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { Icon } from '../ui'

export default function Login() {
  const navigate = useNavigate()
  const { login } = useAuth()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const loginResponse = await api.login(username.trim(), password)
      login(loginResponse)
      navigate('/', { replace: true })
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Login fehlgeschlagen'
      setError(toFriendlyLoginError(message))
    } finally {
      setBusy(false)
    }
  }

  function toFriendlyLoginError(message: string): string {
    if (/401|ung[uü]ltige anmeldedaten/i.test(message))
      return 'Benutzername oder Passwort ist falsch. Bitte erneut versuchen.'
    if (/429|rate|zu viele/i.test(message))
      return 'Zu viele Anmeldeversuche. Bitte kurz warten und erneut versuchen.'
    if (/netz|fetch|failed/i.test(message))
      return 'Server nicht erreichbar. Bitte Verbindung prüfen und erneut versuchen.'
    return message
  }

  return (
    <div className="login-wrap login-split">
      <aside className="login-brand" aria-label="Über JT Health">
        <div className="login-brand-mark" aria-hidden="true">
          JT
        </div>
        <div className="login-brand-name">JT Health</div>
        <p className="login-brand-tag">AI Practice Platform für moderne Physiotherapie-Praxen.</p>
        <ul className="login-brand-points">
          <li>
            <Icon name="sparkles" size={16} />
            KI-Entwürfe mit fachlicher Freigabe
          </li>
          <li>
            <Icon name="audit" size={16} />
            Lückenloser Audit-Trail pro Organisation
          </li>
          <li>
            <Icon name="shield" size={16} />
            Rollen, Freigaben und Mandantentrennung
          </li>
        </ul>
        <p className="login-brand-foot">Synthetische Demo-Daten — keine echten Patientendaten.</p>
      </aside>
      <div className="card login-card">
        <h1>JT Health – Demo</h1>
        <p className="muted">Melde dich mit deinen Zugangsdaten an.</p>
        <form onSubmit={submit}>
          <label htmlFor="username">Benutzername</label>
          <input
            id="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            required
            aria-required="true"
            aria-describedby={error ? 'login-error' : undefined}
          />
          <label htmlFor="password">Passwort</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
            aria-required="true"
          />
          {error && (
            <div className="error" role="alert" id="login-error">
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
        <details className="muted" style={{ marginTop: 12, fontSize: 13 }}>
          <summary style={{ cursor: 'pointer' }}>Demo-Zugänge anzeigen</summary>
          <p style={{ margin: '8px 0 0' }}>
            Rollen: <b>admin</b> (Administration), <b>therapeut</b> (Dokumentation &amp; Freigabe),{' '}
            <b>mitarbeiter</b> (eingeschränkt). Passwörter werden in der Demo-Umgebung bereitgestellt – keine
            echten Patientendaten verwenden.
          </p>
        </details>
      </div>
    </div>
  )
}
