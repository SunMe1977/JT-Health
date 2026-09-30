import { useState } from 'react'
export function NoteTemplate({
  disabled,
  onAppend,
}: {
  disabled: boolean
  onAppend: (text: string) => void
}) {
  const [fields, setFields] = useState({ Befund: '', Maßnahme: '', Verlauf: '' })
  return (
    <details>
      <summary>Strukturierte Notizvorlage</summary>
      <p>Nur ausgefüllte Abschnitte werden an die Notiz angehängt.</p>
      {Object.entries(fields).map(([label, value]) => (
        <label key={label} style={{ display: 'block' }}>
          {label}
          <textarea
            value={value}
            disabled={disabled}
            maxLength={3000}
            onChange={(event) => setFields((previous) => ({ ...previous, [label]: event.target.value }))}
          />
        </label>
      ))}
      <button
        className="secondary"
        disabled={disabled || !Object.values(fields).some((value) => value.trim())}
        onClick={() => {
          onAppend(
            Object.entries(fields)
              .filter(([, value]) => value.trim())
              .map(([label, value]) => `${label}:\n${value.trim()}`)
              .join('\n\n'),
          )
          setFields({ Befund: '', Maßnahme: '', Verlauf: '' })
        }}
      >
        Vorlage an Notiz anhängen
      </button>
    </details>
  )
}
