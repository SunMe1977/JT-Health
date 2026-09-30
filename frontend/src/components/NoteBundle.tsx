import { useState } from 'react'
import type { Note } from '../types'
import { formatDateTime } from '../format'
export function NoteBundle({ notes, onPrepare }: { notes: Note[]; onPrepare: (text: string) => void }) {
  const [selected, setSelected] = useState<number[]>([])
  const chosen = notes
    .filter((note) => selected.includes(note.id))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  const text = chosen
    .map((note) => `${formatDateTime(note.createdAt)} — ${note.author ?? 'Unbekannt'}\n${note.body}`)
    .join('\n\n')
  if (!notes.length) return null
  return (
    <details>
      <summary>Mehrere Notizen zusammenführen</summary>
      <p>Notizen auswählen und die gemeinsame Ausgangsnotiz prüfen.</p>
      {notes.map((note) => (
        <label key={note.id} style={{ display: 'block' }}>
          <input
            type="checkbox"
            checked={selected.includes(note.id)}
            onChange={(event) =>
              setSelected((previous) =>
                event.target.checked ? [...previous, note.id] : previous.filter((id) => id !== note.id),
              )
            }
          />
          {formatDateTime(note.createdAt)} — {note.body.slice(0, 100)}
        </label>
      ))}
      {text && (
        <>
          <pre
            className="draft"
            aria-label="Vorschau der zusammengeführten Notizen"
            style={{ maxHeight: 240, overflow: 'auto', whiteSpace: 'pre-wrap' }}
          >
            {text}
          </pre>
          <p>{text.length} / 20.000 Zeichen</p>
          <button disabled={text.length > 20000} onClick={() => onPrepare(text)}>
            Ausgewählte Notizen übernehmen
          </button>
        </>
      )}
    </details>
  )
}
