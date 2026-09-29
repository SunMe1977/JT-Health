import { useEffect, useState } from 'react'
import { api, waitForEvalRun } from '../api'
import { normalizeLineBreaks } from '../format'
import { useToast, Modal, PageHeader } from '../ui'
import type { OptimizeSuggestion, PromptDetail, PromptEntry, PromptEvaluation } from '../types'

export default function AdminPrompts() {
  const [prompts, setPrompts] = useState<PromptEntry[]>([])
  const [error, setError] = useState<string | null>(null)
  const [promptView, setPromptView] = useState<PromptDetail | null>(null)
  const [promptEdit, setPromptEdit] = useState<PromptDetail | null>(null)
  // Stand beim Oeffnen des Editors — erkennt, ob der Inhalt geaendert wurde
  // (Inhaltsaenderung an verwendeter Version legt eine neue Version an).
  const [editOriginal, setEditOriginal] = useState<Pick<PromptDetail, 'id' | 'version' | 'content'> | null>(
    null,
  )
  const [promptSaving, setPromptSaving] = useState(false)
  const [editTestBusy, setEditTestBusy] = useState(false)
  const [editTestResults, setEditTestResults] = useState<PromptEvaluation[] | null>(null)
  const [editOptimizing, setEditOptimizing] = useState(false)
  const [editSuggestion, setEditSuggestion] = useState<OptimizeSuggestion | null>(null)
  const [showCreate, setShowCreate] = useState(false)
  const [newName, setNewName] = useState('')
  const [newContent, setNewContent] = useState('')
  const [createBusy, setCreateBusy] = useState(false)
  const { notify } = useToast()

  useEffect(() => {
    api
      .adminPrompts()
      .then(setPrompts)
      .catch((e: Error) => setError(e.message))
  }, [])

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
      setEditOriginal({ id: detail.id, version: detail.version, content: detail.content })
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
      const forked = updated.id !== promptEdit.id
      setPromptEdit(null)
      setEditOriginal(null)
      if (forked) {
        notify(
          `Neue Version ${updated.name} v${updated.version} angelegt — v${editOriginal?.version} bleibt unverändert`,
          'success',
        )
      } else {
        notify(`Prompt ${updated.name} v${updated.version} gespeichert`, 'success')
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Prompt konnte nicht gespeichert werden')
    } finally {
      setPromptSaving(false)
    }
  }

  const createPrompt = async () => {
    if (createBusy) return
    if (!newName.trim() || !newContent.trim()) {
      setError('Name und Inhalt dürfen nicht leer sein')
      return
    }
    setCreateBusy(true)
    setError(null)
    try {
      const created = await api.adminCreatePrompt(newName.trim(), newContent.trim())
      setPrompts(await api.adminPrompts())
      setShowCreate(false)
      setNewName('')
      setNewContent('')
      notify(`Master-Prompt ${created.name} v${created.version} angelegt`, 'success')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Prompt konnte nicht angelegt werden')
    } finally {
      setCreateBusy(false)
    }
  }

  const testPromptInEdit = async () => {
    if (!promptEdit || editTestBusy) return
    setEditTestBusy(true)
    setError(null)
    try {
      // Asynchron: Antwort kommt sofort (202), Ergebnis per Polling —
      // synchrone KI-Aufrufe wuerden in Proxy-Timeouts (502) laufen.
      const ticket = await api.evalRunAsync(promptEdit.id)
      notify('Regression läuft im Hintergrund …', 'info')
      const state = await waitForEvalRun(ticket.runId)
      if (state.status === 'FAILED') {
        throw new Error(state.error ?? 'Evaluierung fehlgeschlagen')
      }
      const all = await api.evalList()
      const list = all.filter((e) => e.promptVersionId === promptEdit.id)
      setEditTestResults(list)
      const passed = list.filter(
        (e) => e.regressionStatus === 'PASS' || e.regressionStatus === 'ACCEPTED',
      ).length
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
      const result = await api.optimizePrompt(promptEdit.id)
      setEditSuggestion(result)
      notify('KI-Optimierungsvorschlag erstellt — bitte prüfen, nichts wurde gespeichert', 'success')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Optimierung fehlgeschlagen')
    } finally {
      setEditOptimizing(false)
    }
  }

  const editContentChanged =
    promptEdit != null && editOriginal != null && promptEdit.content.trim() !== editOriginal.content.trim()
  // Inhaltsaenderung an verwendeter Version -> Server legt neue Version an.
  const willFork = promptEdit != null && promptEdit.immutable && editContentChanged

  return (
    <>
      <PageHeader
        icon="doc"
        title="Prompt-Versionen"
        context={
          <>
            System-Prompts ansehen, bearbeiten und testen. Bereits verwendete Versionen sind unveränderbar —
            Inhaltsänderungen legen automatisch eine neue Version an. Die Aktivierung ist exklusiv, jede
            Änderung steht im Audit-Log. Es werden nur Daten der eigenen Organisation angezeigt.
          </>
        }
        actions={
          <button
            onClick={() => {
              setNewName('')
              setNewContent('')
              setShowCreate(true)
            }}
          >
            Neuer Master-Prompt
          </button>
        }
      />
      {error && <div className="error">{error}</div>}
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Version</th>
              <th>Aktiv</th>
              <th>Schutz</th>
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
                  {p.immutable ? (
                    <span className="badge" title="Wird von Dokumenten verwendet — Inhalt unveränderbar">
                      unveränderbar
                    </span>
                  ) : (
                    <span className="muted">änderbar</span>
                  )}
                </td>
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

      {showCreate && (
        <Modal title="Neuer Master-Prompt" onClose={() => !createBusy && setShowCreate(false)}>
          <div className="form-grid">
            <div className="field">
              <label htmlFor="new-prompt-name">Name (z. B. Arztbrief, Befund Kurz)</label>
              <input
                id="new-prompt-name"
                value={newName}
                maxLength={200}
                onChange={(e) => setNewName(e.target.value)}
                autoComplete="off"
              />
            </div>
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="new-prompt-content">Inhalt (System-Prompt)</label>
              <textarea
                id="new-prompt-content"
                rows={12}
                value={newContent}
                onChange={(e) => setNewContent(e.target.value)}
                placeholder="Du bist eine unterstützende KI für eine Physiotherapie-Praxis …"
              />
            </div>
          </div>
          <p className="muted">
            Wird als neue Version 1 angelegt (bei gleichem Namen als Folgeversion) und ist zunächst inaktiv —
            Therapeuten wählen ihn danach pro Fall in der Generierung aus.
          </p>
          <div className="row" style={{ marginTop: 12 }}>
            <button disabled={createBusy} onClick={() => void createPrompt()}>
              {createBusy ? 'Wird angelegt …' : 'Master-Prompt anlegen'}
            </button>
            <button className="secondary" disabled={createBusy} onClick={() => setShowCreate(false)}>
              Abbrechen
            </button>
          </div>
        </Modal>
      )}

      {promptView && (
        <Modal title={`${promptView.name} v${promptView.version}`} onClose={() => setPromptView(null)}>
          <p className="muted">
            {promptView.active ? 'Aktiv' : 'Inaktiv'} ·{' '}
            {promptView.immutable ? 'Unveränderbar (wird verwendet)' : 'Noch ungenutzt'} · Erstellt:{' '}
            {promptView.createdAt}
          </p>
          <pre className="draft">{normalizeLineBreaks(promptView.content)}</pre>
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
          <div className="form-grid">
            <div className="field">
              <label htmlFor="prompt-name">Name</label>
              <input
                id="prompt-name"
                value={promptEdit.name}
                maxLength={200}
                onChange={(e) => setPromptEdit({ ...promptEdit, name: e.target.value })}
              />
            </div>
            <div className="field" style={{ gridColumn: '1 / -1' }}>
              <label htmlFor="prompt-content">Inhalt (System-Prompt)</label>
              <textarea
                id="prompt-content"
                rows={12}
                value={promptEdit.content}
                onChange={(e) => setPromptEdit({ ...promptEdit, content: e.target.value })}
              />
            </div>
          </div>
          {promptEdit.immutable ? (
            <p className="muted">
              Diese Version wird bereits von Dokumenten verwendet und ist unveränderbar. Speichern legt bei
              geändertem Inhalt automatisch eine neue Version an — v{promptEdit.version} bleibt erhalten.
              Reine Aktivierung wirkt direkt (Rückkehr zu älterer Version möglich).
            </p>
          ) : (
            <p className="muted">
              Noch ungenutzt — Name und Inhalt können direkt korrigiert werden. Sobald Dokumente auf diese
              Version verweisen, wird sie unveränderbar.
            </p>
          )}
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
                {
                  editTestResults.filter(
                    (e) => e.regressionStatus === 'PASS' || e.regressionStatus === 'ACCEPTED',
                  ).length
                }
                /{editTestResults.length} bestanden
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
              <pre className="draft">{normalizeLineBreaks(editSuggestion.suggestion)}</pre>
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
              {promptSaving ? 'Speichert …' : willFork ? 'Als neue Version speichern' : 'Speichern'}
            </button>
          </div>
          <p className="muted">
            Jede Änderung wird im Audit-Log nachgewiesen (
            {willFork ? 'PROMPT_CREATED für die neue Version' : 'PROMPT_UPDATED'}).
          </p>
        </Modal>
      )}
    </>
  )
}
