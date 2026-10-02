import { useState } from 'react'
import { request } from '../api'
import { useAuth } from '../auth'
import { hasPermission } from '../rolePermissions'
type Draft = { id: string; status: string; content: string; provider: string; revision: number }
export default function ClinicalSummaryPanel({ patient, report }: { patient: number; report: string }) {
  const { user } = useAuth()
  const [drafts, setDrafts] = useState<Draft[]>([]),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const [checked, setChecked] = useState<Record<string, boolean>>({})
  const base = `/integrations/patients/${patient}/reports/${report}/summaries`
  const run = async (work: () => Promise<Draft[]>) => {
    setBusy(true)
    setError('')
    try {
      setDrafts(await work())
      setChecked({})
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Anfrage fehlgeschlagen')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div>
      <h3>Quellengebundene Zusammenfassung</h3>
      <p>
        Entwürfe können Fehler enthalten. Negationen, Dosierungen, Einheiten und Zeitbezug anhand des
        vollständigen Originals prüfen. Eine Freigabe hier ersetzt keine Abnahme der Anwendung.
      </p>
      {error && <p role="alert">{error}</p>}
      <div className="integration-buttons">
        <button disabled={busy} onClick={() => void run(() => request(base))}>
          Entwürfe laden
        </button>
        {hasPermission(user, 'DOCUMENT_GENERATE_AI') && (
          <>
            {[true, false].map((simulation) => (
              <button
                key={String(simulation)}
                disabled={busy}
                onClick={() =>
                  void run(() =>
                    request(base, {
                      method: 'POST',
                      headers: { 'Idempotency-Key': crypto.randomUUID() },
                      body: JSON.stringify({ simulation }),
                    }),
                  )
                }
              >
                {simulation ? 'Lokalen Testentwurf erzeugen' : 'KI-Entwurf mit Einwilligung erzeugen'}
              </button>
            ))}
          </>
        )}
      </div>
      {drafts.map((draft) => (
        <article key={draft.id}>
          <p>
            {draft.provider} · {draft.status}
          </p>
          <label>
            Inhalt und Quellenbelege
            <textarea
              rows={8}
              value={draft.content}
              readOnly={draft.status !== 'DRAFT_REQUIRES_REVIEW'}
              onChange={(event) => {
                setDrafts((old) =>
                  old.map((value) =>
                    value.id === draft.id ? { ...value, content: event.target.value } : value,
                  ),
                )
                setChecked((old) => ({ ...old, [draft.id]: false }))
              }}
            />
          </label>
          {draft.status === 'DRAFT_REQUIRES_REVIEW' && hasPermission(user, 'DOCUMENT_APPROVE') && (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={checked[draft.id] || false}
                  onChange={(event) => setChecked((old) => ({ ...old, [draft.id]: event.target.checked }))}
                />
                Ich habe den vollständigen Quellbericht fachlich abgeglichen und notwendige Korrekturen
                vorgenommen.
              </label>
              <div className="integration-buttons">
                {[true, false].map((approve) => (
                  <button
                    key={String(approve)}
                    disabled={busy || (approve && !checked[draft.id])}
                    onClick={() =>
                      void run(() =>
                        request(`${base}/${draft.id}/review`, {
                          method: 'POST',
                          body: JSON.stringify({
                            revision: draft.revision,
                            approve,
                            checkedAgainstSource: checked[draft.id] || false,
                            content: draft.content,
                          }),
                        }),
                      )
                    }
                  >
                    {approve ? 'Fachlich freigeben' : 'Verwerfen'}
                  </button>
                ))}
              </div>
            </>
          )}
        </article>
      ))}
    </div>
  )
}
