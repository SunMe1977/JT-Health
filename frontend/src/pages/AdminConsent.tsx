import { useEffect, useState } from 'react'
import { api } from '../api'
import { Icon, Avatar } from '../ui'
import type { AiConsent } from '../types'

export default function AdminConsent() {
  const [consent, setConsent] = useState<AiConsent | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api
      .aiConsent()
      .then(setConsent)
      .catch((e: Error) => setError(e.message))
  }, [])

  const toggleConsent = async () => {
    if (!consent) return
    try {
      const updated = await api.updateAiConsent(!consent.externalAiConsent)
      setConsent(updated)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler beim Speichern')
    }
  }

  return (
    <>
      <h2>
        <Icon name="shield" />
        Datenschutz & KI-Verarbeitung
      </h2>
      <p className="muted">Einwilligung des Mandanten zur Verarbeitung durch externe KI-Provider.</p>
      {error && <div className="error">{error}</div>}
      <div className="card" style={{ maxWidth: 600 }}>
        {consent ? (
          <>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12, marginBottom: 16 }}>
              <Avatar name="Datenschutz" size={40} />
              <div style={{ flex: 1 }}>
                <label
                  style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 15 }}
                >
                  <input
                    type="checkbox"
                    checked={consent.externalAiConsent}
                    onChange={toggleConsent}
                    style={{ width: 20, height: 20, accentColor: 'var(--primary)' }}
                  />
                  Dieser Mandant stimmt der Verarbeitung durch externe KI-Provider zu
                </label>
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
                <label className="field-label">Pseudonymisierungs-Modus</label>
                <span style={{ color: 'var(--text)', fontWeight: 500 }}>{consent.pseudonymizationMode}</span>
              </div>
              <div className="field">
                <label className="field-label">Hinweis Datenresidenz</label>
                <span style={{ color: 'var(--text)', fontWeight: 500 }}>{consent.dataResidencyNote}</span>
              </div>
            </div>
          </>
        ) : (
          <div className="muted">Keine Einstellungsdaten geladen.</div>
        )}
      </div>
    </>
  )
}
