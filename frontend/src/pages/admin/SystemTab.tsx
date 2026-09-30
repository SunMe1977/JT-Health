import { Link } from 'react-router-dom'
import { api } from '../../api'
import type { AiConsent } from '../../types'

export function SystemTab({
  consent,
  onConsent,
  saving,
  setSaving,
  notify,
}: {
  consent: AiConsent | null
  onConsent: (c: AiConsent) => void
  saving: boolean
  setSaving: (b: boolean) => void
  notify: (msg: string, kind?: 'success' | 'error' | 'info') => void
}) {
  const toggle = async () => {
    if (!consent || saving) return
    setSaving(true)
    try {
      const updated = await api.updateAiConsent(!consent.externalAiConsent)
      onConsent(updated)
      notify('KI-Einwilligung gespeichert', 'success')
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Speichern fehlgeschlagen', 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="acc-grid-2">
      <div className="card">
        <h3 style={{ marginTop: 0 }}>KI-Einwilligung (Organisation)</h3>
        {!consent && <p className="acc-muted">Keine Einwilligungsdaten (erfordert CONSENT_READ).</p>}
        {consent && (
          <>
            <p>
              <span className={`badge ${consent.externalAiConsent ? 'approved' : 'pending'}`}>
                {consent.externalAiConsent ? 'Externe KI freigegeben' : 'Nur Mock / lokal'}
              </span>
            </p>
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 14 }}>
              <input
                type="checkbox"
                checked={consent.externalAiConsent}
                onChange={() => void toggle()}
                disabled={saving}
                style={{ width: 20, height: 20 }}
              />
              Dieser Mandant stimmt der Verarbeitung durch externe KI-Provider zu
            </label>
            <p className="acc-muted">Pseudonymisierung: {consent.pseudonymizationMode}</p>
            <p className="acc-muted">Datenresidenz: {consent.dataResidencyNote}</p>
            <p>
              <Link className="link-btn" to="/admin/consent">
                Vollständige Datenschutzseite →
              </Link>
            </p>
          </>
        )}
      </div>
      <div className="card">
        <h3 style={{ marginTop: 0 }}>System & Integrationen</h3>
        <p className="acc-muted">
          Persönliche Einstellungen (Profil, Passwort) stehen für jeden Benutzer unter Einstellungen. Die
          Integrationsübersicht der Organisation erfordert SETTINGS_READ.
        </p>
        <div className="row">
          <Link className="link-btn" to="/settings">
            Einstellungen →
          </Link>
          <Link className="link-btn" to="/audit">
            Audit Log →
          </Link>
        </div>
        <p className="acc-why">
          Die Änderung der Einwilligung wird durch CONSENT_MANAGE erzwungen und auditiert. Ohne Einwilligung
          bleibt der lokale Mock-Provider aktiv — es verlassen keine Daten die Organisation.
        </p>
      </div>
    </div>
  )
}

/* ============================== SECURITY ============================== */
