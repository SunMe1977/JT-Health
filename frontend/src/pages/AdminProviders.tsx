import { useEffect, useState } from 'react'
import { api } from '../api'
import { Icon, PageHeader } from '../ui'
import { t, useT } from '../i18n'
import type { AiModels, ProviderEntry } from '../types'

export default function AdminProviders() {
  useT()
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
      <PageHeader icon="sparkles" title={t('providers.title')} context={t('providers.context')} />
      {error && <div className="error">{error}</div>}
      {providers.find((p) => p.name === 'deepseek')?.warning && (
        <div className="error" role="alert">
          ⚠ DeepSeek: {providers.find((p) => p.name === 'deepseek')?.warning}
          {providers.find((p) => p.name === 'deepseek')?.current && ` – ${t('providers.deepseekSelected')}`}
        </div>
      )}
      {providers.find((p) => p.current) && (
        <p className="muted">
          {t('providers.activeProvider')} <strong>{providers.find((p) => p.current)?.name}</strong>
          {' · '}
          {t('providers.model')} {providers.find((p) => p.current)?.model ?? '–'}
        </p>
      )}
      {aiModels && aiModels.models.length > 0 && providers.some((p) => p.name === 'kilo') && (
        <div className="card" style={{ marginBottom: 12 }}>
          <label htmlFor="kilo-model-select">{t('providers.kiloLabel')}</label>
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
                {m === aiModels.defaultModel ? ` ${t('providers.saved')}` : ''}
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
              {modelSaving ? t('providers.saving') : t('providers.saveModel')}
            </button>
            {modelSaved && <span className="muted">{t('providers.savedOk')}</span>}
          </div>
          <p className="muted" style={{ marginBottom: 0 }}>
            {t('providers.kiloNote', { model: aiModels.defaultModel })}
          </p>
          {selectedModel.startsWith('nvidia/') && (
            <p className="muted" style={{ marginBottom: 0 }}>
              {t('providers.nvidiaNote')}
            </p>
          )}
        </div>
      )}
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>{t('providers.col.name')}</th>
              <th>{t('providers.col.model')}</th>
              <th>{t('providers.col.url')}</th>
              <th>{t('providers.col.active')}</th>
              <th>{t('providers.col.selected')}</th>
              <th>{t('providers.col.note')}</th>
            </tr>
          </thead>
          <tbody>
            {providers.map((p) => (
              <tr key={p.id} className={p.current ? 'row-current' : undefined}>
                <td>{p.name}</td>
                <td>{p.model ?? '–'}</td>
                <td>{p.baseUrl ?? '–'}</td>
                <td>{p.active ? t('providers.yes') : t('providers.no')}</td>
                <td>{p.current ? t('providers.yesProvider') : '–'}</td>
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
