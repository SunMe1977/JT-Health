import { useState } from 'react'
import { portalRequest } from '../integrationApi'
export default function PortalPdfUpload({ token, onSaved }: { token: string; onSaved: () => Promise<void> }) {
  const [preview, setPreview] = useState<{ id: string; text: string; sha256: string } | null>(null)
  const [text, setText] = useState(''),
    [title, setTitle] = useState(''),
    [reviewed, setReviewed] = useState(false)
  const [busy, setBusy] = useState(false),
    [error, setError] = useState('')
  const run = async (work: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await work()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'PDF-Verarbeitung fehlgeschlagen')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="card">
      <h2>PDF lokal auslesen</h2>
      <p>
        Bis 8 MB und 20 Seiten. Gescannte Seiten werden lokal mit OCR erkannt. Vor dem Speichern Text, Zahlen
        und Einheiten mit dem Original vergleichen; Erkennungsfehler korrigieren. Das Original bleibt beim
        Bericht gespeichert.
      </p>
      {error && <p role="alert">{error}</p>}
      <label>
        PDF auswählen
        <input
          type="file"
          accept="application/pdf,.pdf"
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            void run(async () => {
              setPreview(null)
              setReviewed(false)
              if (file.size > 8 * 1024 * 1024) throw new Error('PDF darf höchstens 8 MB groß sein')
              const response = await fetch('/api/v1/patient-portal/pdf/extract', {
                method: 'POST',
                credentials: 'omit',
                cache: 'no-store',
                signal: AbortSignal.timeout(75000),
                headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/pdf' },
                body: file,
              })
              const result = await response.json()
              if (!response.ok) throw new Error(result.message || 'PDF konnte nicht ausgelesen werden')
              setPreview(result)
              setText(result.text)
              setTitle(file.name.replace(/\.pdf$/i, '').slice(0, 150))
            })
          }}
        />
      </label>
      {busy && <p role="status">PDF wird verarbeitet …</p>}
      {preview && (
        <form
          onSubmit={(event) => {
            event.preventDefault()
            void run(async () => {
              await portalRequest(`/pdf/${preview.id}/confirm`, token, 'POST', { title, text, reviewed })
              setPreview(null)
              setText('')
              setTitle('')
              await onSaved()
            })
          }}
        >
          <label>
            Titel
            <input
              required
              maxLength={150}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
            />
          </label>
          <label>
            Erkannter Text
            <textarea
              required
              maxLength={50000}
              rows={12}
              value={text}
              onChange={(event) => {
                setText(event.target.value)
                setReviewed(false)
              }}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={reviewed}
              onChange={(event) => setReviewed(event.target.checked)}
            />
            Ich habe den Text mit dem Original verglichen und Fehler korrigiert.
          </label>
          <button disabled={busy || !reviewed || text.length > 50000}>
            Geprüften Text und Original speichern
          </button>
        </form>
      )}
    </section>
  )
}
