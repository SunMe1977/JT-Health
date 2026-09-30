import { PILOT_MODE } from '../draftStorage'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { Icon } from '../ui'
import { LANGS, getLang, setLang, t, useT } from '../i18n'

export default function Login() {
  const navigate = useNavigate()
  const { login } = useAuth()
  useT()
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [otp, setOtp] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const loginResponse = await api.login(username.trim(), password, otp || undefined)
      await login(loginResponse)
      navigate('/', { replace: true })
    } catch (err) {
      const message = err instanceof Error ? err.message : t('login.failed')
      setError(toFriendlyLoginError(message))
    } finally {
      setBusy(false)
    }
  }

  function toFriendlyLoginError(message: string): string {
    if (/401|ung[uü]ltige anmeldedaten|incorrect|incorrectos|incorrect/i.test(message))
      return t('login.badCredentials')
    if (/429|rate|zu viele|demasiadas|trop de|过多/i.test(message)) return t('login.rateLimited')
    if (/netz|fetch|failed|conexión|connexion|不可达|unreachable/i.test(message))
      return t('login.unreachable')
    return message
  }

  return (
    <div className="login-wrap login-split">
      <aside className="login-brand" aria-label="Über JT Health">
        <div className="login-brand-mark" aria-hidden="true">
          JT
        </div>
        <div className="login-brand-name">JT Health</div>
        <p className="login-brand-tag">{t('login.tag')}</p>
        <ul className="login-brand-points">
          <li>
            <Icon name="sparkles" size={16} />
            {t('login.p1')}
          </li>
          <li>
            <Icon name="audit" size={16} />
            {t('login.p2')}
          </li>
          <li>
            <Icon name="shield" size={16} />
            {t('login.p3')}
          </li>
        </ul>
        <p className="login-brand-foot">
          {PILOT_MODE ? 'Pilotversion · Nur freigegebene Testfälle' : t('login.demo')}
        </p>
      </aside>
      <div className="card login-card">
        <div className="login-lang">
          <label htmlFor="login-language-select">{t('app.language')}</label>
          <select
            id="login-language-select"
            value={getLang()}
            onChange={(e) => setLang(e.target.value as Parameters<typeof setLang>[0])}
          >
            {LANGS.map((l) => (
              <option key={l.code} value={l.code}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
        <h1>{t('login.title')}</h1>
        <p className="muted">{t('login.subtitle')}</p>
        <form onSubmit={submit}>
          <label htmlFor="username">{t('login.username')}</label>
          <input
            id="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            autoComplete="username"
            required
            aria-required="true"
            aria-describedby={error ? 'login-error' : undefined}
          />
          <label htmlFor="password">{t('login.password')}</label>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete="current-password"
            required
            aria-required="true"
          />
          <label htmlFor="otp">Sicherheitscode (bei aktivierter Zwei-Faktor-Anmeldung)</label>
          <input
            id="otp"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
          />
          {PILOT_MODE && (
            <p className="muted">
              Nach 15 Minuten ohne Eingabe wird die Sitzung gesperrt. Private Entwürfe werden auf dem Server
              höchstens 24 Stunden aufbewahrt. Beim Abmelden werden Browserkopien entfernt.
            </p>
          )}
          {error && (
            <div className="error" role="alert" id="login-error">
              {error}
            </div>
          )}
          <div style={{ marginTop: 18 }}>
            <button type="submit" disabled={busy}>
              {busy ? t('login.submitting') : t('login.submit')}
            </button>
          </div>
        </form>
        <p className="muted" style={{ marginTop: 16, marginBottom: 0, fontSize: 13 }}>
          <Link to="/impressum">{t('app.imprint')}</Link> · <Link to="/datenschutz">{t('nav.consent')}</Link>
        </p>
        {!PILOT_MODE && (
          <details className="muted" style={{ marginTop: 12, fontSize: 13 }}>
            <summary style={{ cursor: 'pointer' }}>{t('login.showDemo')}</summary>
            <p style={{ margin: '8px 0 0' }}>{t('login.demoRoles')}</p>
          </details>
        )}
      </div>
    </div>
  )
}
