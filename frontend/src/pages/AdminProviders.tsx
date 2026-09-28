import { useEffect, useState } from 'react'
import { api } from '../api'
import { Icon, PageHeader } from '../ui'
import type { AiModels, ProviderEntry } from '../types'

export default function AdminProviders() {
  const [providers, setProviders] = useState<ProviderEntry[]>([])
  const [aiModels, setAiModels] = useState<AiModels | null>(null)
  const [selectedModel, setSelectedModel] = useState('')
  const [modelSaved, setModelSaved] = useState(false)
  const [modelSaving, setModelSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([api.adminProviders(), api.aiModels()])
      .then(([pr, m]) => {
        setProviders(pr)
        setAiModels(m)
        setSelectedModel(m.defaultModel)
      })
      .catch((e: Error) => setError(e.message))
  }, [])

  const saveModel = async () => {
    if (!selectedModel || modelSaving) return
    setModelSaving(true)
    setModelSaved(false)
    setError(null)
    try {
      const updated = await api.saveKiloModel(selectedModel)
      setAiModels(updated)
      setSelectedModel(updated.defaultModel)
      setModelSaved(true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler beim Speichern des Modells')
    } finally {
      setModelSaving(false)
    }
  }

  return (
    <>
      <PageHeader
        icon="sparkles"
        title="AI-Provider"
        context="Verfügbare KI-Anbieter und Standard-Modell für Dokumentation & Regression."
      />
      {error && <div className="error">{error}</div>}
      {providers.find((p) => p.name === 'deepseek')?.warning && (
        <div className="error" role="alert">
          ⚠ DeepSeek: {providers.find((p) => p.name === 'deepseek')?.warning}
          {providers.find((p) => p.name === 'deepseek')?.current &&
            ' – DeepSeek ist aktuell als AI_PROVIDER ausgewaehlt.'}
        </div>
      )}
      {providers.find((p) => p.current) && (
        <p className="muted">
          Aktiver Provider (AI_PROVIDER): <strong>{providers.find((p) => p.current)?.name}</strong>
          {' · '}
          Modell: {providers.find((p) => p.current)?.model ?? '–'}
        </p>
      )}
      {aiModels && aiModels.models.length > 0 && providers.some((p) => p.name === 'kilo') && (
        <div className="card" style={{ marginBottom: 12 }}>
          <label htmlFor="kilo-model-select">
            Kilo-Modell (Auswahl für Dokumentation & Regression, sobald AI_PROVIDER=kilo)
          </label>
          <select
            id="kilo-model-select"
            value={selectedModel}
            onChange={(e) => {
              setSelectedModel(e.target.value)
              setModelSaved(false)
            }}
            style={{ maxWidth: 480 }}
          >
            {aiModels.models.map((m) => (
              <option key={m} value={m}>
                {m}
                {m === aiModels.defaultModel ? ' (gespeichert)' : ''}
              </option>
            ))}
          </select>
          <div className="row" style={{ marginTop: 10 }}>
            <button
              className="secondary"
              onClick={saveModel}
              disabled={modelSaving || !selectedModel || selectedModel === aiModels.defaultModel}
            >
              <Icon name="check" size={15} />
              {modelSaving ? 'Speichert …' : 'Modell speichern'}
            </button>
            {modelSaved && <span className="muted">Gespeichert ✓ (bleibt nach Reload erhalten)</span>}
          </div>
          <p className="muted" style={{ marginBottom: 0 }}>
            Konfigurierbar via KILO_MODELS (Komma-Liste, nur Free-Modelle) · Standard via KILO_MODEL (
            {aiModels.defaultModel})
          </p>
          {selectedModel.startsWith('nvidia/') && (
            <p className="muted" style={{ marginBottom: 0 }}>
              Hinweis: NVIDIA-Free-Modell (Trial) – Eingaben werden pseudonymisiert übertragen, keine
              Klarnamen.
            </p>
          )}
        </div>
      )}
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Modell</th>
              <th>Basis-URL</th>
              <th>Aktiv</th>
              <th>Ausgewaehlt</th>
              <th>Hinweis</th>
            </tr>
          </thead>
          <tbody>
            {providers.map((p) => (
              <tr key={p.id} className={p.current ? 'row-current' : undefined}>
                <td>{p.name}</td>
                <td>{p.model ?? '–'}</td>
                <td>{p.baseUrl ?? '–'}</td>
                <td>{p.active ? 'Ja' : 'Nein'}</td>
                <td>{p.current ? 'Ja (AI_PROVIDER)' : '–'}</td>
                <td>
                  {p.warning ? (
                    <span className="badge rejected" title={p.warning}>
                      ⚠ {p.warning}
                    </span>
                  ) : (
                    '–'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
