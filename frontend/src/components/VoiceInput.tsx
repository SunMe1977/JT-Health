import { useCallback, useEffect, useRef } from 'react'
import { useSpeechRecognition } from '../hooks/useSpeechRecognition'
import { Icon } from '../ui'

interface VoiceInputProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  'aria-label'?: string
  lang?: string
  id?: string
  style?: React.CSSProperties
  type?: 'text' | 'search' | 'email' | 'tel' | 'url'
}

function errorHint(code: string | null): string | null {
  if (!code) return null
  if (code === 'not-allowed' || code === 'service-not-allowed') {
    return 'Mikrofonzugriff blockiert – bitte im Browser freigeben und erneut tippen.'
  }
  if (code === 'audio-capture') {
    return 'Kein Mikrofon gefunden.'
  }
  if (code === 'network') {
    return 'Spracherkennung derzeit nicht verfügbar (Netzwerk prüfen).'
  }
  return 'Spracherkennung derzeit nicht verfügbar.'
}

/**
 * Gemeinsame Sprachsteuerung fuer Textfeld-Varianten: Klick schaltet die
 * Aufnahme um (kein Halten noetig, mobil-sicher), Diktat wird an den
 * bisherigen Feldinhalt angehaengt statt ihn zu ueberschreiben, Fehler
 * (z. B. blockiertes Mikrofon) werden sichtbar statt nur geloggt.
 */
function useVoiceField(
  value: string,
  onChange: (value: string) => void,
  focusField: () => void,
  lang: string,
  disabled: boolean,
) {
  const valueRef = useRef(value)
  const baseRef = useRef('')
  useEffect(() => {
    valueRef.current = value
  }, [value])

  const { isListening, isSupported, error, toggle } = useSpeechRecognition({
    lang,
    continuous: true,
    interimResults: true,
    onResult: (transcript: string) => {
      if (!transcript.trim()) return
      const base = baseRef.current
      onChange(base ? `${base.replace(/\s+$/, '')} ${transcript.trimStart()}` : transcript)
    },
    onError: (code: string) => {
      if (code !== 'no-speech' && code !== 'aborted') {
        console.warn('Speech recognition error:', code)
      }
    },
  })

  const handleToggle = useCallback(() => {
    if (disabled || !isSupported) return
    if (!isListening) {
      // Stand zu Sitzungsbeginn einfriegen — danach eingehende Teilergebnisse
      // werden daran angehaengt, bestehender Text bleibt erhalten.
      baseRef.current = valueRef.current
      focusField()
    }
    toggle()
  }, [disabled, isSupported, isListening, toggle, focusField])

  return { isListening, isSupported, hint: errorHint(error), handleToggle }
}

const micButtonStyle = (isListening: boolean, disabled: boolean): React.CSSProperties => ({
  position: 'absolute',
  right: 8,
  top: 8,
  zIndex: 1,
  background: isListening ? 'var(--danger)' : 'var(--primary)',
  color: '#fff',
  border: 'none',
  borderRadius: 6,
  width: 32,
  height: 32,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: disabled ? 'not-allowed' : 'pointer',
  opacity: disabled ? 0.5 : 1,
  transition: 'background 0.2s',
})

function MicButton({
  isListening,
  disabled,
  onToggle,
}: {
  isListening: boolean
  disabled: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      aria-label={isListening ? 'Spracherkennung stoppen' : 'Spracherkennung starten'}
      aria-pressed={isListening}
      style={micButtonStyle(isListening, disabled)}
    >
      <span
        style={{
          display: 'inline-flex',
          animation: isListening ? 'pulse 1s infinite' : 'none',
        }}
      >
        <Icon name="mic" size={16} />
      </span>
    </button>
  )
}

function VoiceStyle() {
  return (
    <style
      dangerouslySetInnerHTML={{
        __html: `
        @keyframes pulse {
          0%, 100% { opacity: 1; transform: scale(1); }
          50% { opacity: 0.7; transform: scale(1.05); }
        }
      `,
      }}
    />
  )
}

function ErrorHint({ hint }: { hint: string | null }) {
  if (!hint) return null
  return (
    <div className="error" role="alert" style={{ marginTop: 4 }}>
      {hint}
    </div>
  )
}

export function VoiceTextarea({
  value,
  onChange,
  placeholder,
  disabled,
  'aria-label': ariaLabel,
  lang = 'de-DE',
  id,
  style,
}: VoiceInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const { isListening, isSupported, hint, handleToggle } = useVoiceField(
    value,
    onChange,
    () => textareaRef.current?.focus(),
    lang,
    disabled ?? false,
  )

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      onChange(e.target.value)
    },
    [onChange],
  )

  if (!isSupported) {
    return (
      <textarea
        ref={textareaRef}
        id={id}
        value={value}
        onChange={handleChange}
        placeholder={placeholder}
        disabled={disabled}
        aria-label={ariaLabel}
        style={style}
      />
    )
  }

  return (
    <div style={{ position: 'relative', display: 'flex', flexDirection: 'column' }}>
      <textarea
        ref={textareaRef}
        id={id}
        value={value}
        onChange={handleChange}
        placeholder={placeholder}
        disabled={disabled}
        aria-label={ariaLabel}
        style={{ paddingRight: 48, ...style }}
      />
      <MicButton isListening={isListening} disabled={disabled ?? false} onToggle={handleToggle} />
      <VoiceStyle />
      <ErrorHint hint={hint} />
    </div>
  )
}

export function VoiceInput({
  value,
  onChange,
  placeholder,
  disabled,
  'aria-label': ariaLabel,
  lang = 'de-DE',
  id,
  style,
  type = 'text',
}: VoiceInputProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const { isListening, isSupported, hint, handleToggle } = useVoiceField(
    value,
    onChange,
    () => inputRef.current?.focus(),
    lang,
    disabled ?? false,
  )

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      onChange(e.target.value)
    },
    [onChange],
  )

  if (!isSupported) {
    return (
      <input
        ref={inputRef}
        type={type}
        id={id}
        value={value}
        onChange={handleChange}
        placeholder={placeholder}
        disabled={disabled}
        aria-label={ariaLabel}
        style={style}
      />
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
        <input
          ref={inputRef}
          type={type}
          id={id}
          value={value}
          onChange={handleChange}
          placeholder={placeholder}
          disabled={disabled}
          aria-label={ariaLabel}
          style={{ paddingRight: 48, flex: 1, ...style }}
        />
        <MicButton isListening={isListening} disabled={disabled ?? false} onToggle={handleToggle} />
        <VoiceStyle />
      </div>
      <ErrorHint hint={hint} />
    </div>
  )
}
