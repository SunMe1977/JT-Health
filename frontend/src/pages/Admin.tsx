import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { api, roleLabel } from '../api'
import { useToast, Modal, Icon } from '../ui'
import type {
  AdminUser,
  AiConsent,
  AiModels,
  EvaluationTestCase,
  OptimizeSuggestion,
  PromptDetail,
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
  const [aiModels, setAiModels] = useState<AiModels | null>(null)
  const [selectedModel, setSelectedModel] = useState('')
  const [modelSaved, setModelSaved] = useState(false)
  const [modelSaving, setModelSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [evalBusy, setEvalBusy] = useState(false)
  const [dialog, setDialog] = useState<null | { type: 'accept' | 'score'; id: number }>(null)
  const [dialogText, setDialogText] = useState('')
  const [dialogBusy, setDialogBusy] = useState(false)
  const [userDialog, setUserDialog] = useState<null | { type: 'create' } | { type: 'reset'; id: number; username: string }>(null)
  const [promptView, setPromptView] = useState<PromptDetail | null>(null)
  const [promptEdit, setPromptEdit] = useState<PromptDetail | null>(null)
  const [promptSaving, setPromptSaving] = useState(false)
  const [editTestBusy, setEditTestBusy] = useState(false)
  const [editTestResults, setEditTestResults] = useState<PromptEvaluation[] | null>(null)
  const [editOptimizing, setEditOptimizing] = useState(false)
  const [editSuggestion, setEditSuggestion] = useState<OptimizeSuggestion | null>(null)
  const [newUsername, setNewUsername] = useState('')
  const [newDisplayName, setNewDisplayName] = useState('')
  const [newRole, setNewRole] = useState('THERAPIST')
  const [newPassword, setNewPassword] = useState('')
  const [resetPassword, setResetPassword] = useState('')
  const [userBusy, setUserBusy] = useState(false)
  const { notify } = useToast()
  const location = useLocation()

  // Anker aus dem Sidebar-Untermenue (z. B. /admin#admin-prompts) anspringen.
  // Laeuft erneut nach dem Datenladen, weil sich die Seitenhoehe aendert.
  useEffect(() => {
    if (location.hash) {
      document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'start' })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.hash, users.length, prompts.length])

  useEffect(() => {
    Promise.all([
      api.adminUsers(),
      api.adminPrompts(),
      api.adminProviders(),
      api.aiConsent(),
      api.evalTestCases(),
      api.evalList(),
      api.aiModels(),
    ])
      .then(([u, p, pr, c, tc, ev, m]) => {
        setUsers(u)
        setPrompts(p)
        setProviders(pr)
        setConsent(c)
        setTestCases(tc)
        setEvaluations(ev)
        setAiModels(m)
        setSelectedModel(m.defaultModel)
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

  const runEvaluations = async (promptVersionId?: number) => {
    const targetId = promptVersionId ?? prompts[0]?.id
    if (targetId == null) return
    setEvalBusy(true)
    setError(null)
    try {
      const list = await api.evalRun(targetId, selectedModel || undefined)
      setEvaluations(list)
      const passed = list.filter((e) => e.regressionStatus === 'PASS' || e.regressionStatus === 'ACCEPTED').length
      notify(`Regression abgeschlossen: ${passed}/${list.length} bestanden`, 'success')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler bei Evaluierung')
    } finally {
      setEvalBusy(false)
    }
  }

  const viewPrompt = async (id: number) => {
    setError(null)
    try {
      setPromptView(await api.adminPrompt(id))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Prompt konnte nicht geladen werden')
    }
  }

  const editPrompt = async (id: number) => {
    setError(null)
    try {
      const detail = await api.adminPrompt(id)
      setPromptEdit(detail)
      setEditTestResults(null)
      setEditSuggestion(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Prompt konnte nicht geladen werden')
    }
  }

  const savePrompt = async () => {
    if (!promptEdit || promptSaving) return
    if (!promptEdit.name.trim() || !promptEdit.content.trim()) {
      setError('Name und Inhalt dürfen nicht leer sein')
      return
    }
    setPromptSaving(true)
    setError(null)
    try {
      const updated = await api.adminUpdatePrompt(promptEdit.id, {
        name: promptEdit.name.trim(),
        content: promptEdit.content.trim(),
        active: promptEdit.active,
      })
      // Neu laden: Bei exklusiver Aktivierung aendern sich auch andere Zeilen.
      const fresh = await api.adminPrompts()
      setPrompts(fresh)
      setPromptEdit(null)
      notify(`Prompt ${updated.name} v${updated.version} gespeichert`, 'success')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Prompt konnte nicht gespeichert werden')
    } finally {
      setPromptSaving(false)
    }
  }

  const testPromptInEdit = async () => {
    if (!promptEdit || editTestBusy) return
    setEditTestBusy(true)
    setError(null)
    try {
      const list = await api.evalRun(promptEdit.id, selectedModel || undefined)
      setEditTestResults(list)
      setEvaluations(list)
      const passed = list.filter((e) => e.regressionStatus === 'PASS' || e.regressionStatus === 'ACCEPTED').length
      notify(`Regression: ${passed}/${list.length} bestanden`, passed === list.length ? 'success' : 'info')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler bei Evaluierung')
    } finally {
      setEditTestBusy(false)
    }
  }

  const optimizePromptInEdit = async () => {
    if (!promptEdit || editOptimizing) return
    setEditOptimizing(true)
    setError(null)
    try {
      const result = await api.optimizePrompt(promptEdit.id, selectedModel || undefined)
      setEditSuggestion(result)
      notify('KI-Optimierungsvorschlag erstellt — bitte prüfen, nichts wurde gespeichert', 'success')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Optimierung fehlgeschlagen')
    } finally {
      setEditOptimizing(false)
    }
  }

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

  const reloadUsers = async () => {
    try {
      setUsers(await api.adminUsers())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Benutzer konnten nicht geladen werden')
    }
  }

  const createUser = async () => {
    if (userBusy) return
    setUserBusy(true)
    setError(null)
    try {
      const created = await api.adminCreateUser(
        newUsername.trim(),
        newDisplayName.trim(),
        newRole,
        newPassword,
      )
      setUsers((rows) => [...rows, created].sort((a, b) => a.username.localeCompare(b.username)))
      setUserDialog(null)
      notify(`Benutzer ${created.username} angelegt`, 'success')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Benutzer konnte nicht angelegt werden')
    } finally {
      setUserBusy(false)
    }
  }

  const toggleUserEnabled = async (u: AdminUser) => {
    setError(null)
    try {
      const updated = await api.adminUpdateUser(u.id, { enabled: !u.enabled })
      setUsers((rows) => rows.map((r) => (r.id === u.id ? updated : r)))
      notify(
        updated.enabled ? `Benutzer ${u.username} aktiviert` : `Benutzer ${u.username} deaktiviert`,
        'success',
      )
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Status konnte nicht geändert werden')
    }
  }

  const updateUserRole = async (u: AdminUser, role: string) => {
    if (role === u.role) return
    setError(null)
    try {
      const updated = await api.adminUpdateUser(u.id, { role })
      setUsers((rows) => rows.map((r) => (r.id === u.id ? updated : r)))
      notify(`Rolle von ${u.username} geändert (${roleLabel(updated.role)})`, 'success')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Rolle konnte nicht geändert werden')
      await reloadUsers()
    }
  }

  const resetUserPassword = async () => {
    if (userDialog?.type !== 'reset' || userBusy) return
    setUserBusy(true)
    setError(null)
    try {
      await api.adminResetUserPassword(userDialog.id, resetPassword)
      setUserDialog(null)
      notify(`Passwort für ${userDialog.username} zurückgesetzt`, 'success')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Passwort konnte nicht zurückgesetzt werden')
    } finally {
      setUserBusy(false)
    }
  }

  const [markerDrafts, setMarkerDrafts] = useState<Record<number, string>>({})
  const [markerSaving, setMarkerSaving] = useState<number | null>(null)

  const saveTestCaseMarkers = async (testCaseId: number) => {
    const current = testCases.find((t) => t.id === testCaseId)
    const value = markerDrafts[testCaseId] ?? current?.expectedOutput ?? ''
    setMarkerSaving(testCaseId)
    setError(null)
    try {
      const updated = await api.evalUpdateTestCase(testCaseId, value)
      setTestCases((rows) => rows.map((r) => (r.id === testCaseId ? updated : r)))
      setMarkerDrafts((d) => {
        const next = { ...d }
        delete next[testCaseId]
        return next
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler beim Speichern der Marker')
    } finally {
      setMarkerSaving(null)
    }
  }

  const confirmDialog = async () => {
    if (!dialog || dialogBusy) return
    setDialogBusy(true)
    try {
      if (dialog.type === 'accept') {
        const updated = await api.evalAccept(dialog.id, dialogText.trim())
        setEvaluations((rows) => rows.map((r) => (r.id === dialog.id ? updated : r)))
        notify('Regression als gültig übernommen', 'success')
      } else {
        const score = Number(dialogText)
        if (!Number.isInteger(score) || score < 1 || score > 5) {
          setError('Score muss eine ganze Zahl zwischen 1 und 5 sein')
          return
        }
        const updated = await api.evalScore(dialog.id, score, '')
        setEvaluations((rows) => rows.map((r) => (r.id === dialog.id ? updated : r)))
        notify(`Bewertung ${score}/5 gespeichert`, 'success')
      }
      setDialog(null)
      setDialogText('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler beim Speichern')
    } finally {
      setDialogBusy(false)
    }
  }

  return (
    <>
      <h2>
        <Icon name="shield" />
        Admin
      </h2>
      <p className="muted">Verwaltung von Benutzern, Prompt-Versionen und AI-Providern.</p>
      {error && <div className="error">{error}</div>}

      <div className="grid stats">
        <div className="card stat">
          <h3>AI Provider</h3>
          <div className="value" style={{ fontSize: 22 }}>
            {providers.find((p) => p.current)?.name ?? '–'}
          </div>
          <span className="muted" style={{ fontSize: 12 }}>
            <span className="dot" aria-hidden="true" />
            Connected
          </span>
        </div>
        <div className="card stat">
          <h3>AI Modell</h3>
          <div className="value" style={{ fontSize: 15, wordBreak: 'break-all' }}>
            {aiModels?.defaultModel ?? providers.find((p) => p.current)?.model ?? '–'}
          </div>
          <span className="muted" style={{ fontSize: 12 }}>
            {aiModels ? `${aiModels.models.length} Free-Modelle konfiguriert` : '–'}
          </span>
        </div>
        <div className="card stat">
          <h3>Prompt Version</h3>
          <div className="value" style={{ fontSize: 22 }}>
            {prompts.find((p) => p.active) ? `v${prompts.find((p) => p.active)?.version}` : '–'}
          </div>
          <span className="muted" style={{ fontSize: 12 }}>
            {prompts.some((p) => p.active) ? (
              <>
                <span className="dot" aria-hidden="true" />
                Active
              </>
            ) : (
              '–'
            )}
          </span>
        </div>
        <div className="card stat">
          <h3>Regression</h3>
          <div className="value" style={{ fontSize: 22 }}>
            {evaluations.length === 0
              ? '–'
              : `${evaluations.filter((e) => e.regressionStatus === 'PASS' || e.regressionStatus === 'ACCEPTED').length} / ${evaluations.length}`}
          </div>
          <span className="muted" style={{ fontSize: 12 }}>
            {evaluations.length === 0 ? 'noch kein Lauf' : 'bestanden (PASS/ACCEPTED)'}
          </span>
        </div>
      </div>

      <h3 className="section-title" id="admin-benutzer">
        <Icon name="users" />
        Benutzer
      </h3>
      <div style={{ marginBottom: 12 }}>
        <button
          onClick={() => {
            setNewUsername('')
            setNewDisplayName('')
            setNewRole('THERAPIST')
            setNewPassword('')
            setUserDialog({ type: 'create' })
          }}
        >
          Neuer Benutzer
        </button>
      </div>
      <div className="table-scroll">
        <table>
        <thead>
          <tr>
            <th>Benutzername</th>
            <th>Anzeigename</th>
            <th>Rolle</th>
            <th>Organisation</th>
            <th>Status</th>
            <th>Aktionen</th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td>{u.username}</td>
              <td>{u.displayName}</td>
              <td>
                <select
                  aria-label={`Rolle für ${u.username}`}
                  value={u.role}
                  onChange={(e) => void updateUserRole(u, e.target.value)}
                >
                  <option value="ADMIN">Admin</option>
                  <option value="THERAPIST">Therapeut</option>
                  <option value="MITARBEITER">Mitarbeiter</option>
                </select>
              </td>
              <td>{u.organisation}</td>
              <td>
                <span className={u.enabled ? 'badge approved' : 'badge'}>
                  {u.enabled ? 'Aktiv' : 'Deaktiviert'}
                </span>
              </td>
              <td>
                <button
                  className="secondary"
                  onClick={() => void toggleUserEnabled(u)}
                >
                  {u.enabled ? 'Deaktivieren' : 'Aktivieren'}
                </button>{' '}
                <button
                  className="secondary"
                  onClick={() => {
                    setResetPassword('')
                    setUserDialog({ type: 'reset', id: u.id, username: u.username })
                  }}
                >
                  Passwort
                </button>
              </td>
            </tr>
          ))}
        </tbody>
        </table>
      </div>
      {userDialog?.type === 'create' && (
        <Modal title="Neuer Benutzer" onClose={() => setUserDialog(null)}>
          <label htmlFor="new-username">Benutzername</label>
          <input
            id="new-username"
            value={newUsername}
            onChange={(e) => setNewUsername(e.target.value)}
            autoComplete="off"
          />
          <label htmlFor="new-displayname">Anzeigename</label>
          <input
            id="new-displayname"
            value={newDisplayName}
            onChange={(e) => setNewDisplayName(e.target.value)}
            autoComplete="off"
          />
          <label htmlFor="new-role">Rolle</label>
          <select id="new-role" value={newRole} onChange={(e) => setNewRole(e.target.value)}>
            <option value="ADMIN">Admin</option>
            <option value="THERAPIST">Therapeut</option>
            <option value="MITARBEITER">Mitarbeiter</option>
          </select>
          <label htmlFor="new-password">Passwort</label>
          <input
            id="new-password"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
          />
          <p className="muted">Mindestens 8 Zeichen. Der Benutzer kann es später selbst ändern.</p>
          <button disabled={userBusy} onClick={() => void createUser()}>
            {userBusy ? 'Wird angelegt …' : 'Benutzer anlegen'}
          </button>
        </Modal>
      )}
      {userDialog?.type === 'reset' && (
        <Modal title={`Passwort zurücksetzen (${userDialog.username})`} onClose={() => setUserDialog(null)}>
          <label htmlFor="reset-password">Neues Passwort</label>
          <input
            id="reset-password"
            type="password"
            value={resetPassword}
            onChange={(e) => setResetPassword(e.target.value)}
            autoComplete="new-password"
          />
          <p className="muted">Mindestens 8 Zeichen. Alle Sitzungen des Benutzers werden beendet.</p>
          <button disabled={userBusy} onClick={() => void resetUserPassword()}>
            {userBusy ? 'Wird gespeichert …' : 'Passwort speichern'}
          </button>
        </Modal>
      )}

      <h3 className="section-title" id="admin-prompts">
        <Icon name="doc" />
        Prompt-Versionen
      </h3>
      <div className="table-scroll">
        <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Version</th>
            <th>Aktiv</th>
            <th>Aktionen</th>
          </tr>
        </thead>
        <tbody>
          {prompts.map((p) => (
            <tr key={p.id} className={p.active ? 'row-current' : undefined}>
              <td>{p.name}</td>
              <td>v{p.version}</td>
              <td>{p.active ? 'Ja' : 'Nein'}</td>
              <td>
                <div className="row">
                  <button className="secondary" onClick={() => void viewPrompt(p.id)}>
                    Ansehen
                  </button>
                  <button className="secondary" onClick={() => void editPrompt(p.id)}>
                    Bearbeiten
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
        </table>
      </div>

      {promptView && (
        <Modal title={`${promptView.name} v${promptView.version}`} onClose={() => setPromptView(null)}>
          <p className="muted">
            {promptView.active ? 'Aktiv' : 'Inaktiv'} · Erstellt:{' '}
            {promptView.createdAt}
          </p>
          <pre className="draft">{promptView.content}</pre>
          <div className="row" style={{ marginTop: 12 }}>
            <button
              className="secondary"
              onClick={() => {
                setPromptView(null)
                void editPrompt(promptView.id)
              }}
            >
              Bearbeiten
            </button>
          </div>
        </Modal>
      )}

      {promptEdit && (
        <Modal
          title={`${promptEdit.name} v${promptEdit.version} bearbeiten`}
          onClose={() => setPromptEdit(null)}
        >
          <label htmlFor="prompt-name">Name</label>
          <input
            id="prompt-name"
            value={promptEdit.name}
            maxLength={200}
            onChange={(e) => setPromptEdit({ ...promptEdit, name: e.target.value })}
          />
          <label htmlFor="prompt-content">Inhalt (System-Prompt)</label>
          <textarea
            id="prompt-content"
            rows={12}
            value={promptEdit.content}
            onChange={(e) => setPromptEdit({ ...promptEdit, content: e.target.value })}
          />
          <label>
            <input
              type="checkbox"
              checked={promptEdit.active}
              disabled={promptEdit.active && prompts.filter((p) => p.active).length <= 1}
              onChange={(e) => setPromptEdit({ ...promptEdit, active: e.target.checked })}
              style={{ width: 'auto', marginRight: 8 }}
            />
            Aktiv (exklusiv — deaktiviert alle anderen Versionen, wird für neue Entwürfe verwendet)
          </label>
          {promptEdit.active && prompts.filter((p) => p.active).length <= 1 && (
            <p className="muted">
              Letzte aktive Version — zum Deaktivieren zuerst eine andere Version aktivieren.
            </p>
          )}
          <div className="row" style={{ marginTop: 12 }}>
            <button
              className="secondary"
              disabled={editTestBusy}
              onClick={() => void testPromptInEdit()}
              title="Regression für diese Version ausführen"
            >
              {editTestBusy ? 'Testet …' : 'Testen'}
            </button>
            <button
              className="secondary"
              disabled={editOptimizing}
              onClick={() => void optimizePromptInEdit()}
              title="KI erstellt einen Verbesserungsvorschlag (wird nicht gespeichert)"
            >
              {editOptimizing ? 'Optimiert …' : 'Mit KI optimieren'}
            </button>
          </div>
          {editTestResults && (
            <div style={{ marginTop: 10 }}>
              <b>Testergebnis</b>
              <p className="muted" style={{ margin: '4px 0' }}>
                {editTestResults.filter((e) => e.regressionStatus === 'PASS' || e.regressionStatus === 'ACCEPTED').length}
                /{editTestResults.length} bestanden
                {selectedModel ? ` · Modell: ${selectedModel}` : ''}
              </p>
              <ul style={{ margin: '4px 0', paddingLeft: 18 }}>
                {editTestResults.map((e) => (
                  <li key={e.id}>
                    <span
                      className={`badge ${e.regressionStatus === 'PASS' || e.regressionStatus === 'ACCEPTED' ? 'approved' : 'rejected'}`}
                    >
                      {e.regressionStatus ?? '–'}
                    </span>{' '}
                    {e.title ?? `Testfall #${e.testCaseId}`}
                    {e.missingMarkers && e.missingMarkers.length > 0 && (
                      <span className="muted"> — fehlt: {e.missingMarkers.join(' · ')}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {editSuggestion && (
            <div style={{ marginTop: 10 }}>
              <b>KI-Vorschlag</b>
              <p className="muted" style={{ margin: '4px 0' }}>
                Modell: {editSuggestion.model ?? '–'} · Berücksichtigte Fehler:{' '}
                {editSuggestion.failuresConsidered} · Noch nichts gespeichert.
              </p>
              <pre className="draft">{editSuggestion.suggestion}</pre>
              <div className="row" style={{ marginTop: 8 }}>
                <button
                  className="secondary"
                  onClick={() => {
                    if (!promptEdit) return
                    setPromptEdit({ ...promptEdit, content: editSuggestion.suggestion })
                    setEditSuggestion(null)
                  }}
                >
                  In Bearbeitung übernehmen
                </button>
                <button className="secondary" onClick={() => setEditSuggestion(null)}>
                  Verwerfen
                </button>
              </div>
            </div>
          )}
          <div className="row" style={{ marginTop: 12 }}>
            <button disabled={promptSaving} onClick={() => void savePrompt()}>
              {promptSaving ? 'Speichert …' : 'Speichern'}
            </button>
          </div>
          <p className="muted">Jede Änderung wird im Audit-Log nachgewiesen (PROMPT_UPDATED).</p>
        </Modal>
      )}

      <h3 className="section-title" id="admin-provider">
        <Icon name="sparkles" />
        AI-Provider
      </h3>
      {providers.find((p) => p.name === 'deepseek')?.warning && (
        <div className="error" role="alert">
          ⚠ DeepSeek: {providers.find((p) => p.name === 'deepseek')?.warning}
          {providers.find((p) => p.name === 'deepseek')?.current &&
            ' – DeepSeek ist aktuell als AI_PROVIDER ausgewaehlt.'}
        </div>
      )}
      {providers.find((p) => p.current) && (
        <p className="muted">
          Aktiver Provider (AI_PROVIDER):{' '}
          <strong>{providers.find((p) => p.current)?.name}</strong>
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
            Konfigurierbar via KILO_MODELS (Komma-Liste, nur Free-Modelle) · Standard via
            KILO_MODEL ({aiModels.defaultModel})
          </p>
          {selectedModel.startsWith('nvidia/') && (
            <p className="muted" style={{ marginBottom: 0 }}>
              Hinweis: NVIDIA-Free-Modell (Trial) – Eingaben werden pseudonymisiert übertragen,
              keine Klarnamen.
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

      <h3 className="section-title" id="admin-consent">
        <Icon name="shield" />
        Datenschutz & KI-Verarbeitung
      </h3>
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

      <h3 className="section-title" id="admin-evaluation">
        <Icon name="approval" />
        Prompt-Evaluierung & Regression
      </h3>
      <div className="card">
        <div className="row">
          <button onClick={() => void runEvaluations()} disabled={evalBusy || prompts.length === 0}>
            <Icon name="play" size={14} />
            {evalBusy ? 'Laeuft …' : 'Regression gegen alle Testfälle ausführen'}
          </button>
          <span className="muted">Testfälle: {testCases.map((t) => t.title).join(' · ')}</span>
          {selectedModel && (
            <span className="muted">
              Modell: <strong>{selectedModel}</strong>
            </span>
          )}
        </div>
        {testCases.length > 0 && (
          <div style={{ marginTop: 12 }}>
            {testCases.map((t) => (
              <details key={t.id} style={{ marginTop: 6 }}>
                <summary>
                  {t.testKey} – {t.title}
                </summary>
                <div>
                  <strong>Meldung (Eingabe):</strong>
                  <pre className="draft">{t.inputNotes ?? '–'}</pre>
                </div>
                <div>
                  <strong>Erwartet (Struktur-Marker, Semikolon-separiert):</strong>
                  <pre className="draft">{t.expectedOutput ?? '–'}</pre>
                </div>
                <div>
                  <label htmlFor={`markers-${t.id}`}>
                    Marker anpassen (z. B. nach Modellwechsel, toleranter ohne Nummerierung)
                  </label>
                  <textarea
                    id={`markers-${t.id}`}
                    rows={2}
                    style={{ minHeight: 48 }}
                    value={markerDrafts[t.id] ?? t.expectedOutput ?? ''}
                    onChange={(e) =>
                      setMarkerDrafts((d) => ({ ...d, [t.id]: e.target.value }))
                    }
                  />
                  <div className="row" style={{ marginTop: 8 }}>
                      <button
                      className="secondary"
                      disabled={markerSaving === t.id}
                      onClick={() => saveTestCaseMarkers(t.id)}
                    >
                      <Icon name="check" size={14} />
                      {markerSaving === t.id ? 'Speichert …' : 'Marker speichern'}
                    </button>
                    <span className="muted">Danach Regression erneut ausführen.</span>
                  </div>
                </div>
              </details>
            ))}
          </div>
        )}
      </div>
      {evaluations.length > 0 && (
        <div className="table-scroll">
          <table data-testid="evaluations-table">
          <thead>
            <tr>
              <th>Testfall</th>
              <th>Modell</th>
              <th>Regression</th>
              <th>Score</th>
              <th>Reviewer</th>
              <th>Meldung / Vorschlag</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {evaluations.map((e) => (
              <tr key={e.id}>
                <td>
                  {e.testKey ?? `#${e.testCaseId}`}
                  {e.title ? ` – ${e.title}` : ''}
                </td>
                <td>{e.model ?? '–'}</td>
                <td>
                  <span
                    className={`badge ${e.regressionStatus === 'PASS' || e.regressionStatus === 'ACCEPTED' ? 'approved' : 'rejected'}`}
                  >
                    {e.regressionStatus ?? '–'}
                  </span>
                  {e.regressionStatus === 'FAIL' && e.missingMarkers && e.missingMarkers.length > 0 && (
                    <div className="muted" style={{ marginTop: 4, fontSize: 12 }}>
                      Fehlt: {e.missingMarkers.join(' · ')}
                    </div>
                  )}
                </td>
                <td>{e.manualScore ?? '–'}</td>
                <td>{e.reviewer ?? '–'}</td>
                <td>
                  <details open={e.regressionStatus === 'FAIL'}>
                    <summary>Anzeigen</summary>
                    {e.regressionStatus === 'FAIL' && (
                      <div>
                        <strong>Fehlende Struktur-Marker:</strong>
                        <pre className="draft">
                          {(e.missingMarkers && e.missingMarkers.length > 0
                            ? e.missingMarkers.join('\n')
                            : '–') +
                            '\n\nDer KI-Output enthaelt nicht alle erwarteten Abschnitte. ' +
                            'Tipp: Prompt schaerfen oder Testfall-Marker anpassen.'}
                        </pre>
                      </div>
                    )}
                    <div>
                      <strong>Meldung (Eingabe):</strong>
                      <pre className="draft">{e.inputNotes ?? '–'}</pre>
                    </div>
                    <div>
                      <strong>Erwartet (Struktur-Marker):</strong>
                      <pre className="draft">{e.expectedOutput ?? '–'}</pre>
                    </div>
                    <div>
                      <strong>Vorschlag (KI-Output):</strong>
                      <pre className="draft">{e.generatedOutput ?? '–'}</pre>
                    </div>
                    {e.note && (
                      <div>
                        <strong>Notiz:</strong> {e.note}
                      </div>
                    )}
                  </details>
                </td>
                <td style={{ textAlign: 'right' }}>
                  {e.regressionStatus === 'FAIL' && (
                    <button
                      className="secondary"
                      onClick={() => {
                        setDialog({ type: 'accept', id: e.id })
                        setDialogText('')
                      }}
                    >
                      <Icon name="approval" size={14} />
                      Als gültig übernehmen
                    </button>
                  )}{' '}
                  <button
                    className="secondary"
                    onClick={() => {
                      setDialog({ type: 'score', id: e.id })
                      setDialogText('')
                    }}
                  >
                    <Icon name="edit" size={14} />
                    Bewerten
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          </table>
        </div>
      )}
      {dialog && (
        <Modal
          title={dialog.type === 'accept' ? 'FAIL als gültig übernehmen' : 'Manuell bewerten'}
          onClose={() => {
            if (!dialogBusy) {
              setDialog(null)
              setDialogText('')
            }
          }}
        >
          {dialog.type === 'accept' ? (
            <>
              <label htmlFor="eval-note">Begründung (wird mit Reviewer gespeichert)</label>
              <textarea
                id="eval-note"
                value={dialogText}
                onChange={(e) => setDialogText(e.target.value)}
                placeholder="Warum ist dieser Output fachlich in Ordnung?"
              />
            </>
          ) : (
            <>
              <label htmlFor="eval-score">Qualitätsbewertung (1–5)</label>
              <input
                id="eval-score"
                inputMode="numeric"
                value={dialogText}
                onChange={(e) => setDialogText(e.target.value)}
                placeholder="z. B. 4"
              />
            </>
          )}
          <div className="row" style={{ marginTop: 12 }}>
            <button onClick={confirmDialog} disabled={dialogBusy}>
              <Icon name="check" size={15} />
              {dialogBusy ? 'Speichert …' : 'Speichern'}
            </button>
            <button
              className="secondary"
              onClick={() => {
                setDialog(null)
                setDialogText('')
              }}
              disabled={dialogBusy}
            >
              Abbrechen
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
