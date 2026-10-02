import { useEffect, useState } from 'react'
import { portalRequest } from '../integrationApi'
export default function PortalAiConsent({ token }: { token: string }) {
  const [provider, setProvider] = useState('')
  const [allowed, setAllowed] = useState(false),
    [ready, setReady] = useState(false),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true
    portalRequest<{ allowed: boolean; provider: string }>('/ai-consent', token)
      .then((value) => {
        if (active) {
          setAllowed(value.allowed)
          setProvider(value.provider)
          setReady(true)
        }
      })
      .catch(() => {
        if (active) setError('KI-Freigabestatus konnte nicht geladen werden')
      })
    return () => {
      active = false
    }
  }, [token])
  return (
    <section className="card">
      <h2>Optionale KI-Verarbeitung</h2>
      <p>
        Konfigurierter Anbieter: {provider || 'wird geladen'}. Bei einem Anbieterwechsel ist eine neue
        Zustimmung erforderlich.
      </p>
      <p>
        Eine freigegebene behandelnde Person kann Ihre Berichte durch den von der Praxis konfigurierten
        externen KI-Dienst zusammenfassen lassen. Bekannte Identifikatoren werden vorab entfernt; der Text
        kann trotzdem personenbezogene Angaben enthalten. Anbieter und Datenschutzbedingungen bitte vor Ihrer
        Zustimmung mit der Praxis klären. Die Freigabe gilt für Ihre Portalberichte und ist jederzeit
        widerrufbar. Bereits erfolgte Übertragungen werden dadurch nicht rückgängig gemacht. Lokale
        Testentwürfe benötigen diese Freigabe nicht.
      </p>
      {error && <p role="alert">{error}</p>}
      <label>
        <input
          type="checkbox"
          disabled={!ready || busy}
          checked={allowed}
          onChange={(event) => {
            const next = event.target.checked
            setBusy(true)
            setError('')
            portalRequest<{ allowed: boolean }>('/ai-consent', token, 'POST', { allowed: next })
              .then((value) => setAllowed(value.allowed))
              .catch(() => setError('Freigabe konnte nicht geändert werden'))
              .finally(() => setBusy(false))
          }}
        />
        Ich erlaube die beschriebene externe KI-Verarbeitung meiner Berichte.
      </label>
    </section>
  )
}
