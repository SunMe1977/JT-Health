import { useEffect, useState } from 'react'
import { api } from '../api'
import { Avatar, PageHeader } from '../ui'
import { t, useT } from '../i18n'
import type { AiConsent } from '../types'

export default function AdminConsent() {
  useT()
  const [consent, setConsent] = useState<AiConsent | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    setLoading(true)
    api
      .aiConsent()
      .then((c) => {
        setConsent(c)
        setError(null)
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  const toggleConsent = async () => {
    if (!consent || saving) return
    setSaving(true)
    setSaved(false)
    setError(null)
    try {
      const updated = await api.updateAiConsent(!consent.externalAiConsent)
      setConsent(updated)
      setSaved(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : t('consent.saveError'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <PageHeader icon="shield" title={t('consent.title')} context={t('consent.context')} />
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      {saved && !error && (
        <p className="status-line" role="status">
          <span className="dot" aria-hidden="true" />
          {t('consent.saved')}
        </p>
      )}
      {loading && <div className="muted">{t('consent.loading')}</div>}
      <div className="card" style={{ maxWidth: 600 }}>
        {consent ? (
          <>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 16 }}>
              <Avatar name="Datenschutz" size={40} />
              <div style={{ flex: 1 }}>
                <p style={{ margin: '0 0 8px' }}>
                  <span className={`badge ${consent.externalAiConsent ? 'approved' : 'pending'}`}>
                    {consent.externalAiConsent ? t('consent.external') : t('consent.local')}
                  </span>
                </p>
                <label
                  style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 15 }}
                >
                  <input
                    type="checkbox"
                    checked={consent.externalAiConsent}
                    onChange={toggleConsent}
                    disabled={saving}
                    aria-describedby="consent-hint"
                    style={{ width: 20, height: 20, accentColor: 'var(--primary)' }}
                  />
                  {t('consent.label')}
                </label>
                <p id="consent-hint" className="muted" style={{ fontSize: 13 }}>
                  {saving ? t('consent.saving') : t('consent.hint')}
                </p>
              </div>
            </div>
            <div
              style={{
                display: 'grid',
                gap: 8,
                marginTop: 16,
                paddingTop: 16,
                borderTop: '1px solid var(--border)',
              }}
            >
              <div className="field">
                <span className="field-label">{t('consent.pseudo')}</span>
                <span style={{ color: 'var(--text)', fontWeight: 500 }}>{consent.pseudonymizationMode}</span>
              </div>
              <div className="field">
                <span className="field-label">{t('consent.residency')}</span>
                <span style={{ color: 'var(--text)', fontWeight: 500 }}>{consent.dataResidencyNote}</span>
              </div>
            </div>
          </>
        ) : (
          !loading && <div className="muted">{t('consent.noData')}</div>
        )}
      </div>
    </>
  )
}
