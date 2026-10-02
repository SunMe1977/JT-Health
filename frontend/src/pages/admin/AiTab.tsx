import { Link } from 'react-router-dom'
import { Icon } from '../../ui'
import type { AiModels, PromptEntry, ProviderEntry } from '../../types'

export function AiTab({
  providers,
  prompts,
  aiModels,
}: {
  providers: ProviderEntry[]
  prompts: PromptEntry[]
  aiModels: AiModels | null
}) {
  const active = providers.find((p) => p.current)
  return (
    <>
      <div className="acc-kpis">
        <div className="acc-kpi">
          <h3>
            <Icon name="sparkles" size={14} /> Aktiver Provider
          </h3>
          <div className="acc-kpi-value" style={{ fontSize: 20 }}>
            {active?.name ?? '–'}
          </div>
          <div className="acc-kpi-sub">Modell: {active?.model ?? aiModels?.defaultModel ?? '–'}</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="doc" size={14} /> Prompt-Versionen
          </h3>
          <div className="acc-kpi-value">{prompts.length}</div>
          <div className="acc-kpi-sub">{prompts.filter((p) => p.active).length} aktiv</div>
        </div>
        <div className="acc-kpi">
          <h3>
            <Icon name="check" size={14} /> Provider-Status
          </h3>
          <div className="acc-kpi-value" style={{ fontSize: 20 }}>
            {providers.filter((p) => p.active).length}/{providers.length || '–'}
          </div>
          <div className="acc-kpi-sub">aktive Provider</div>
        </div>
      </div>
      <div className="acc-grid-2">
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Provider</h3>
          {providers.length === 0 && (
            <p className="acc-muted">
              Keine Provider-Daten (erfordert AI_PROVIDER_MANAGE oder AI_MODEL_READ).
            </p>
          )}
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
            {providers.map((p) => (
              <li key={p.id}>
                {p.name}{' '}
                <span className="acc-muted">
                  · {p.model ?? 'kein Modell'} · {p.active ? 'aktiv' : 'inaktiv'}
                  {p.current ? ' · ausgewählt' : ''}
                </span>
                {p.warning && (
                  <div>
                    <span className="badge rejected">⚠ {p.warning}</span>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <p style={{ marginBottom: 0 }}>
            <Link className="link-btn" to="/admin/providers">
              Provider verwalten →
            </Link>
          </p>
        </div>
        <div className="card">
          <h3 style={{ marginTop: 0 }}>Prompts & Regression</h3>
          {prompts.length === 0 && (
            <p className="acc-muted">Keine Prompt-Daten (erfordert AI_PROMPT_MANAGE).</p>
          )}
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13.5 }}>
            {prompts.slice(0, 10).map((p) => (
              <li key={p.id}>
                {p.name}{' '}
                <span className="acc-muted">
                  · v{p.version}
                  {p.active ? ' · aktiv' : ''}
                </span>
              </li>
            ))}
          </ul>
          {aiModels && (
            <p className="acc-muted">
              Standardmodell: {aiModels.defaultModel} · {aiModels.models.length} Modelle verfügbar
            </p>
          )}
          <div className="row">
            <Link className="link-btn" to="/admin/prompts">
              Prompt-Versionen →
            </Link>
            <Link className="link-btn" to="/admin/evaluations">
              Regression & Tests →
            </Link>
          </div>
        </div>
      </div>
      <p className="acc-why">
        Die KI-Konfiguration bleibt auf ihren eigenen Seiten (erzwungen durch AI_PROVIDER_MANAGE /
        AI_PROMPT_MANAGE / AI_EVALUATION_RUN). Dieser Reiter fasst den Stand für Administratoren zusammen.
      </p>
    </>
  )
}

/* ============================== SYSTEM ============================== */
