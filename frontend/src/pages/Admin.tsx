import { useEffect, useState } from 'react'
import { api } from '../api'
import type {
  AdminUser,
  AiConsent,
  EvaluationTestCase,
  PromptEntry,
  PromptEvaluation,
  ProviderEntry,
} from '../types'

export default function Admin() {
  const [users, setUsers] = useState<AdminUser[]>([])
  const [prompts, setPrompts] = useState<PromptEntry[]>([])
  const [providers, setProviders] = useState<ProviderEntry[]>([])
  const [consent, setConsent] = useState<AiConsent | null>(null)
  const [testCases, setTestCases] = useState<EvaluationTestCase[]>([])
  const [evaluations, setEvaluations] = useState<PromptEvaluation[]>([])
  const [error, setError] = useState<string | null>(null)
  const [evalBusy, setEvalBusy] = useState(false)

  useEffect(() => {
    Promise.all([
      api.adminUsers(),
      api.adminPrompts(),
      api.adminProviders(),
      api.aiConsent(),
      api.evalTestCases(),
      api.evalList(),
    ])
      .then(([u, p, pr, c, tc, ev]) => {
        setUsers(u)
        setPrompts(p)
        setProviders(pr)
        setConsent(c)
        setTestCases(tc)
        setEvaluations(ev)
      })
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

  const runEvaluations = async () => {
    if (prompts.length === 0) return
    setEvalBusy(true)
    setError(null)
    try {
      const list = await api.evalRun(prompts[0].id)
      setEvaluations(list)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler bei Evaluierung')
    } finally {
      setEvalBusy(false)
    }
  }

  const scoreEvaluation = async (evaluationId: number) => {
    const value = window.prompt('Manuelle Qualitaetsbewertung (1-5):')
    const score = Number(value)
    if (value === null || Number.isNaN(score) || score < 1 || score > 5) return
    try {
      const updated = await api.evalScore(evaluationId, score, '')
      setEvaluations((rows) => rows.map((r) => (r.id === evaluationId ? updated : r)))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler beim Bewerten')
    }
  }

  return (
    <>
      <h2>Admin</h2>
      <p className="muted">Verwaltung von Benutzern, Prompt-Versionen und AI-Providern.</p>
      {error && <div className="error">{error}</div>}

      <h3 className="section-title">Benutzer</h3>
      <table>
        <thead>
          <tr>
            <th>Benutzername</th>
            <th>Anzeigename</th>
            <th>Rolle</th>
            <th>Organisation</th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td>{u.username}</td>
              <td>{u.displayName}</td>
              <td>
                <span className="badge action">{u.role}</span>
              </td>
              <td>{u.organisation}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 className="section-title">Prompt-Versionen</h3>
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Version</th>
            <th>Aktiv</th>
          </tr>
        </thead>
        <tbody>
          {prompts.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td>
              <td>v{p.version}</td>
              <td>{p.active ? 'Ja' : 'Nein'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 className="section-title">AI-Provider</h3>
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Modell</th>
            <th>Basis-URL</th>
            <th>Aktiv</th>
          </tr>
        </thead>
        <tbody>
          {providers.map((p) => (
            <tr key={p.id}>
              <td>{p.name}</td>
              <td>{p.model ?? '–'}</td>
              <td>{p.baseUrl ?? '–'}</td>
              <td>{p.active ? 'Ja' : 'Nein'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 className="section-title">Datenschutz & KI-Verarbeitung</h3>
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

      <h3 className="section-title">Prompt-Evaluierung & Regression</h3>
      <div className="card">
        <div className="row">
          <button onClick={runEvaluations} disabled={evalBusy}>
            {evalBusy ? 'Laeuft …' : 'Regression gegen alle Testfälle ausführen'}
          </button>
          <span className="muted">Testfälle: {testCases.map((t) => t.title).join(' · ')}</span>
        </div>
      </div>
      {evaluations.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Testfall</th>
              <th>Modell</th>
              <th>Regression</th>
              <th>Score</th>
              <th>Reviewer</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {evaluations.map((e) => (
              <tr key={e.id}>
                <td>#{e.testCaseId}</td>
                <td>{e.model ?? '–'}</td>
                <td>
                  <span className={`badge ${e.regressionStatus === 'PASS' ? 'approved' : 'rejected'}`}>
                    {e.regressionStatus ?? '–'}
                  </span>
                </td>
                <td>{e.manualScore ?? '–'}</td>
                <td>{e.reviewer ?? '–'}</td>
                <td style={{ textAlign: 'right' }}>
                  <button className="secondary" onClick={() => scoreEvaluation(e.id)}>
                    Bewerten
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  )
}
