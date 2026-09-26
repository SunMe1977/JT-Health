import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api, roleLabel } from '../api'
import { useAuth } from '../auth'
import { hasPermission } from '../rolePermissions'
import { useToast } from '../ui'
import type { AiConsent } from '../types'
import { EmptyState, ErrorPanel, Skeleton, Icon } from '../ui'

export default function Settings() {
  const { user } = useAuth()
  const { notify } = useToast()
  const [consent, setConsent] = useState<AiConsent | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newPasswordRepeat, setNewPasswordRepeat] = useState('')
  const [passwordError, setPasswordError] = useState<string | null>(null)
  const [passwordSaving, setPasswordSaving] = useState(false)

  // UX-Gates aus Backend-Permissions (Backend: CONSENT_READ/MANAGE).
  const canReadConsent = hasPermission(user, 'CONSENT_READ')
  const canManageConsent = hasPermission(user, 'CONSENT_MANAGE')

  const load = () => {
    setLoading(true)
    setError(null)
    api
      .aiConsent()
      .then((c) => {
        setConsent(c)
        setError(null)
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  const changePassword = async () => {
    if (passwordSaving) return
    setPasswordError(null)
    if (newPassword !== newPasswordRepeat) {
      setPasswordError('Die neuen Passwörter stimmen nicht überein')
      return
    }
    setPasswordSaving(true)
    try {
      await api.changePassword(currentPassword, newPassword)
      setCurrentPassword('')
      setNewPassword('')
      setNewPasswordRepeat('')
      notify('Passwort geändert', 'success')
    } catch (e) {
      setPasswordError(e instanceof Error ? e.message : 'Passwort konnte nicht geändert werden')
    } finally {
      setPasswordSaving(false)
    }
  }

  const toggleConsent = async () => {
    if (!consent || saving) return
    setSaving(true)
    try {
      const updated = await api.updateAiConsent(!consent.externalAiConsent)
      setConsent(updated)
      notify('KI-Einwilligung gespeichert', 'success')
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Speichern fehlgeschlagen', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <h2>
        <Icon name="gear" />
        Einstellungen
      </h2>
      <p className="muted">Profil, Organisation und KI-Verarbeitung – alles an einem Ort.</p>

      <h3 className="section-title">Profil</h3>
      <div className="card">
        <dl className="meta-grid">
          <div>
            <dt>Name</dt>
            <dd>{user?.displayName ?? '–'}</dd>
          </div>
          <div>
            <dt>Benutzername</dt>
            <dd>{user?.username ?? '–'}</dd>
          </div>
          <div>
            <dt>Rolle</dt>
            <dd>{user ? roleLabel(user.role) : '–'}</dd>
          </div>
          <div>
            <dt>Organisation</dt>
            <dd>{user?.organisation ?? '–'}</dd>
          </div>
        </dl>
        <p className="muted" style={{ marginBottom: 0 }}>
          Bei Rollenwechsel wende dich an einen Admin.
        </p>
      </div>

      <h3 className="section-title">Passwort ändern</h3>
      <div className="card">
        {passwordError && (
          <div className="error" role="alert">
            {passwordError}
          </div>
        )}
        <label htmlFor="current-password">Aktuelles Passwort</label>
        <input
          id="current-password"
          type="password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          autoComplete="current-password"
        />
        <label htmlFor="new-password">Neues Passwort</label>
        <input
          id="new-password"
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          autoComplete="new-password"
        />
        <label htmlFor="new-password-repeat">Neues Passwort wiederholen</label>
        <input
          id="new-password-repeat"
          type="password"
          value={newPasswordRepeat}
          onChange={(e) => setNewPasswordRepeat(e.target.value)}
          autoComplete="new-password"
        />
        <p className="muted">Mindestens 8 Zeichen.</p>
        <button disabled={passwordSaving} onClick={() => void changePassword()}>
          {passwordSaving ? 'Wird geändert …' : 'Passwort ändern'}
        </button>
      </div>

      {canReadConsent && <h3 className="section-title">KI-Verarbeitung & Datenschutz</h3>}
      {canReadConsent && (loading || error) && (
        <>
          {loading && <Skeleton lines={3} label="Einstellungen werden geladen" />}
          {error && !loading && <ErrorPanel message={error} onRetry={load} />}
        </>
      )}
      {canReadConsent && !loading && !error && !consent && (
        <EmptyState
          title="Keine Einstellungsdaten"
          hint="Die Organisation hat noch keine KI-Einstellungen."
        />
      )}
      {canReadConsent && !loading && !error && consent && (
        <div className="card">
          <label>
            <input
              type="checkbox"
              checked={consent.externalAiConsent}
              onChange={toggleConsent}
              disabled={saving || !canManageConsent}
              style={{ width: 'auto', marginRight: 8 }}
            />
            Dieser Mandant stimmt der Verarbeitung durch externe KI-Provider zu
          </label>
          <p className="muted">Pseudonymisierungs-Modus: {consent.pseudonymizationMode}</p>
          <p className="muted" style={{ marginBottom: 0 }}>
            Hinweis Datenresidenz: {consent.dataResidencyNote}
          </p>
        </div>
      )}

      <div className="row" style={{ marginTop: 16 }}>
        <Link className="link-btn" to="/">
          ← Zurück zum Dashboard
        </Link>
      </div>
    </>
  )
}
