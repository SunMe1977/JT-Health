import { useEffect, useState } from 'react'
import { api, waitForEvalRun } from '../api'
import { normalizeLineBreaks } from '../format'
import { useToast, Modal, Icon, PageHeader, ConfirmDialog } from '../ui'
import type { AiModels, EvaluationTestCase, PromptEntry, PromptEvaluation } from '../types'

export default function AdminEvaluations() {
  const [prompts, setPrompts] = useState<PromptEntry[]>([])
  const [selectedVersionId, setSelectedVersionId] = useState<number | ''>('')
  const [testCases, setTestCases] = useState<EvaluationTestCase[]>([])
  const [evaluations, setEvaluations] = useState<PromptEvaluation[]>([])
  const [aiModels, setAiModels] = useState<AiModels | null>(null)
  const [selectedModel, setSelectedModel] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [evalBusy, setEvalBusy] = useState(false)
  const [dialog, setDialog] = useState<null | { type: 'accept' | 'score'; id: number }>(null)
  const [dialogText, setDialogText] = useState('')
  const [dialogBusy, setDialogBusy] = useState(false)
  const [markerDrafts, setMarkerDrafts] = useState<Record<number, string>>({})
  const [markerSaving, setMarkerSaving] = useState<number | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  const [clearBusy, setClearBusy] = useState(false)
  const { notify } = useToast()

  useEffect(() => {
    Promise.all([api.adminPrompts(), api.evalTestCases(), api.evalList(), api.aiModels()])
      .then(([p, tc, ev, m]) => {
        setPrompts(p)
        const active = p.find((v) => v.active) ?? p[0]
        if (active) setSelectedVersionId(active.id)
        setTestCases(tc)
        setEvaluations(ev)
        setAiModels(m)
        setSelectedModel(m.defaultModel)
      })
      .catch((e: Error) => setError(e.message))
  }, [])

  const runEvaluations = async () => {
    if (selectedVersionId === '' || evalBusy) return
    setEvalBusy(true)
    setError(null)
    try {
      const ticket = await api.evalRunAsync(selectedVersionId, selectedModel || undefined)
      notify('Regression läuft im Hintergrund …', 'info')
      const state = await waitForEvalRun(ticket.runId)
      if (state.status === 'FAILED') {
        throw new Error(state.error ?? 'Evaluierung fehlgeschlagen')
      }
      const list = await api.evalList()
      setEvaluations(list)
      const passed = list.filter(
        (e) => e.regressionStatus === 'PASS' || e.regressionStatus === 'ACCEPTED',
      ).length
      notify(`Regression abgeschlossen: ${passed} bestanden`, 'success')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler bei Evaluierung')
    } finally {
      setEvalBusy(false)
    }
  }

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

  const clearHistory = async () => {
    if (clearBusy) return
    setClearBusy(true)
    setError(null)
    try {
      const result = await api.evalClearHistory()
      setEvaluations(await api.evalList())
      setConfirmClear(false)
      notify(`Evaluierungs-Historie gelöscht (${result.deleted} Einträge)`, 'success')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Verlauf konnte nicht gelöscht werden')
    } finally {
      setClearBusy(false)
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
      <PageHeader
        icon="approval"
        title="Prompt-Evaluierung & Regression"
        context="Regression gegen Testfälle ausführen, Marker pflegen, Ergebnisse reviewen. Nur Daten der eigenen Organisation — Verlauf löschen betrifft ausschließlich sie."
      />
      {error && <div className="error">{error}</div>}
      <div className="card">
        <div className="form-grid" style={{ alignItems: 'end' }}>
          <div className="field">
            <label htmlFor="eval-version">Prompt-Version</label>
            <select
              id="eval-version"
              value={selectedVersionId}
              onChange={(e) => setSelectedVersionId(e.target.value === '' ? '' : Number(e.target.value))}
              style={{ minWidth: 280 }}
            >
              {prompts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} v{p.version}
                  {p.active ? ' (aktiv)' : ''}
                </option>
              ))}
            </select>
          </div>
          {aiModels && aiModels.models.length > 0 && (
            <div className="field">
              <label htmlFor="eval-model">Modell</label>
              <select
                id="eval-model"
                value={selectedModel}
                onChange={(e) => setSelectedModel(e.target.value)}
                style={{ minWidth: 280 }}
              >
                {aiModels.models.map((m) => (
                  <option key={m} value={m}>
                    {m}
                    {m === aiModels.defaultModel ? ' (Standard)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="field">
            <button onClick={() => void runEvaluations()} disabled={evalBusy || selectedVersionId === ''}>
              <Icon name="play" size={14} />
              {evalBusy ? 'Läuft …' : 'Regression gegen alle Testfälle ausführen'}
            </button>
          </div>
          <div className="field">
            <button
              className="secondary"
              onClick={() => setConfirmClear(true)}
              disabled={evalBusy || clearBusy || evaluations.length === 0}
              title="Alte Läufe (fremde Modelle, veraltete Marker) entfernen — wird auditiert"
            >
              <Icon name="x" size={14} />
              Verlauf löschen
            </button>
          </div>
        </div>
        <p className="muted" style={{ marginBottom: 0, marginTop: 12 }}>
          Testfälle: {testCases.map((t) => t.title).join(' · ')}
        </p>
        {testCases.length > 0 && (
          <div style={{ marginTop: 12 }}>
            {testCases.map((t) => (
              <details key={t.id} style={{ marginTop: 6 }}>
                <summary>
                  {t.testKey} – {t.title}
                </summary>
                <div>
                  <strong>Meldung (Eingabe):</strong>
                  <pre className="draft">{normalizeLineBreaks(t.inputNotes) || '–'}</pre>
                </div>
                <div>
                  <strong>Erwartet (Struktur-Marker, Semikolon-separiert):</strong>
                  <pre className="draft">{normalizeLineBreaks(t.expectedOutput) || '–'}</pre>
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
                    onChange={(e) => setMarkerDrafts((d) => ({ ...d, [t.id]: e.target.value }))}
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
                    {e.regressionStatus === 'ERROR' && (
                      <div className="muted" style={{ marginTop: 4, fontSize: 12 }} title={e.note ?? ''}>
                        {e.note ? `Grund: ${e.note}` : 'Provider-Aufruf fehlgeschlagen (kein Output)'}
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
                          {(!e.missingMarkers || e.missingMarkers.length === 0) && (
                            <p className="muted" style={{ fontSize: 12 }}>
                              Status veraltet: Die Testfall-Marker wurden seit diesem Lauf geändert — gegen
                              die aktuellen Marker fehlt nichts mehr. Neu laufen lassen oder als gültig
                              übernehmen.
                            </p>
                          )}
                        </div>
                      )}
                      <div>
                        <strong>Meldung (Eingabe):</strong>
                        <pre className="draft">{normalizeLineBreaks(e.inputNotes) || '–'}</pre>
                      </div>
                      <div>
                        <strong>Erwartet (Struktur-Marker):</strong>
                        <pre className="draft">{normalizeLineBreaks(e.expectedOutput) || '–'}</pre>
                      </div>
                      <div>
                        <strong>Vorschlag (KI-Output):</strong>
                        <pre className="draft">{normalizeLineBreaks(e.generatedOutput) || '–'}</pre>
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
          <div className="form-grid">
            {dialog.type === 'accept' ? (
              <div className="field" style={{ gridColumn: '1 / -1' }}>
                <label htmlFor="eval-note">Begründung (wird mit Reviewer gespeichert)</label>
                <textarea
                  id="eval-note"
                  value={dialogText}
                  onChange={(e) => setDialogText(e.target.value)}
                  placeholder="Warum ist dieser Output fachlich in Ordnung?"
                />
              </div>
            ) : (
              <div className="field">
                <label htmlFor="eval-score">Qualitätsbewertung (1–5)</label>
                <input
                  id="eval-score"
                  inputMode="numeric"
                  value={dialogText}
                  onChange={(e) => setDialogText(e.target.value)}
                  placeholder="z. B. 4"
                />
              </div>
            )}
          </div>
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
      {confirmClear && (
        <ConfirmDialog
          title="Evaluierungs-Verlauf löschen"
          body={
            <>
              <p>
                Alle {evaluations.length} gespeicherten Evaluierungsergebnisse (fremde Modelle, alte
                Marker-Stände, Fehlversuche) werden unwiderruflich gelöscht. Danach neu laufen lassen für eine
                saubere Übersicht.
              </p>
              <p className="muted">
                Die Löschung selbst wird auditiert (EVALUATION_HISTORY_CLEARED). Testfälle und Marker bleiben
                erhalten.
              </p>
            </>
          }
          confirmLabel="Verlauf löschen"
          danger
          busy={clearBusy}
          busyLabel="Wird gelöscht …"
          onConfirm={() => void clearHistory()}
          onCancel={() => !clearBusy && setConfirmClear(false)}
        />
      )}
    </>
  )
}
