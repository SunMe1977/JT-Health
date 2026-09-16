import { useEffect, useState } from 'react'
import { api } from '../api'
import { Icon } from '../ui'
import type { AiConsent } from '../types'

export default function AdminConsent() {
  const [consent, setConsent] = useState<AiConsent | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    api.aiConsent()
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
      <div className="card">
        {consent && (
          <>
            <label>
              <input
                type="checkbox"
                checked={consent.externalAiConsent}
                onChange={toggleConsent}
                style={{ width: 'auto', marginRight: 8 }}
              />
              Dieser Mandant stimmt der Verarbeitung durch externe KI-Provider zu
            </label>
            <p className="muted">
              Pseudonymisierungs-Modus: {consent.pseudonymizationMode}
            </p>
            <p className="muted">Hinweis Datenresidenz: {consent.dataResidencyNote}</p>
          </>
        )}
      </div>
    </>
  )
}
