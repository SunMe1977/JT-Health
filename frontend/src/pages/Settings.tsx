import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { hasPermission } from '../rolePermissions'
import { useToast } from '../ui'
import { t, useT } from '../i18n'
import type { AiConsent } from '../types'
import { EmptyState, ErrorPanel, Skeleton, PageHeader } from '../ui'

export default function Settings() {
  const { user } = useAuth()
  useT()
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
      setPasswordError(t('settings.mismatch'))
      return
    }
    setPasswordSaving(true)
    try {
      await api.changePassword(currentPassword, newPassword)
      setCurrentPassword('')
      setNewPassword('')
      setNewPasswordRepeat('')
      notify(t('settings.changed'), 'success')
    } catch (e) {
      setPasswordError(e instanceof Error ? e.message : t('settings.changeError'))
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
      <PageHeader icon="gear" title={t('settings.title')} context={t('settings.context')} />
      {hasPermission(user, 'SETTINGS_MANAGE') && (
        <div className="card">
          <h2>Integrationen</h2>
          <p>API-Zugänge, Sandbox-Abläufe, Patientenportal und FHIR-Austausch.</p>
          <Link className="link-btn" to="/integrations">
            Integration Studio öffnen
          </Link>
        </div>
      )}

      <h3 className="section-title">{t('settings.profile')}</h3>
      <div className="card">
        <dl className="meta-grid">
          <div>
            <dt>{t('settings.name')}</dt>
            <dd>{user?.displayName ?? '–'}</dd>
          </div>
          <div>
            <dt>{t('settings.username')}</dt>
            <dd>{user?.username ?? '–'}</dd>
          </div>
          <div>
            <dt>{t('settings.role')}</dt>
            <dd>{user ? t(`role.${user.role}`) : '–'}</dd>
          </div>
          <div>
            <dt>{t('settings.org')}</dt>
            <dd>{user?.organisation ?? '–'}</dd>
          </div>
        </dl>
        <p className="muted" style={{ marginBottom: 0 }}>
          {t('settings.roleNote')}
        </p>
      </div>

      <h3 className="section-title">{t('settings.password')}</h3>
      <div className="card">
        {passwordError && (
          <div className="error" role="alert">
            {passwordError}
          </div>
        )}
        <label htmlFor="current-password">{t('settings.current')}</label>
        <input
          id="current-password"
          type="password"
          value={currentPassword}
          onChange={(e) => setCurrentPassword(e.target.value)}
          autoComplete="current-password"
        />
        <label htmlFor="new-password">{t('settings.new')}</label>
        <input
          id="new-password"
          type="password"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          autoComplete="new-password"
        />
        <label htmlFor="new-password-repeat">{t('settings.repeat')}</label>
        <input
          id="new-password-repeat"
          type="password"
          value={newPasswordRepeat}
          onChange={(e) => setNewPasswordRepeat(e.target.value)}
          autoComplete="new-password"
        />
        <p className="muted">{t('settings.minHint')}</p>
        <button disabled={passwordSaving} onClick={() => void changePassword()}>
          {passwordSaving ? t('settings.changing') : t('settings.change')}
        </button>
      </div>

      {canReadConsent && <h3 className="section-title">{t('settings.ai')}</h3>}
      {canReadConsent && (loading || error) && (
        <>
          {loading && <Skeleton lines={3} label={t('settings.loading')} />}
          {error && !loading && <ErrorPanel message={error} onRetry={load} />}
        </>
      )}
      {canReadConsent && !loading && !error && !consent && (
        <EmptyState title={t('settings.noData')} hint={t('settings.noDataHint')} />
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
            {t('settings.consentLabel')}
          </label>
          <p className="muted">{t('settings.pseudo', { mode: consent.pseudonymizationMode })}</p>
          <p className="muted" style={{ marginBottom: 0 }}>
            {t('settings.residency', { note: consent.dataResidencyNote })}
          </p>
        </div>
      )}

      <div className="row" style={{ marginTop: 16 }}>
        <Link className="link-btn" to="/">
          {t('settings.back')}
        </Link>
      </div>
    </>
  )
}
