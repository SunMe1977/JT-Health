import { t, useT } from '../i18n'
import { useCallback, useEffect, useRef } from 'react'
import { useSpeechRecognition } from '../hooks/useSpeechRecognition'
import { Icon } from '../ui'

interface VoiceInputProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  voiceDisabled?: boolean
  onListeningChange?: (listening: boolean) => void
  stopRequest?: number
  'aria-label'?: string
  'aria-describedby'?: string
  'aria-invalid'?: boolean
  lang?: string
  id?: string
  style?: React.CSSProperties
  type?: 'text' | 'search' | 'email' | 'tel' | 'url'
}

function errorHint(code: string | null): string | null {
  if (!code) return null
  if (code === 'no-speech') {
    return t('workflow.text31')
  }
  if (code === 'insecure-context') {
    return t('workflow.text32')
  }
  if (code === 'start-timeout' || code === 'start-failed') {
    return t('workflow.text33')
  }
  if (code === 'not-allowed' || code === 'service-not-allowed') {
    return t('workflow.text34')
  }
  if (code === 'audio-capture') {
    return t('workflow.text35')
  }
  if (code === 'network') {
    return t('workflow.text36')
  }
  return t('workflow.text37')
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
  const manualRef = useRef(false)
  useEffect(() => {
    valueRef.current = value
  }, [value])

  const { isListening, isSupported, error, status, toggle, stop } = useSpeechRecognition({
    lang,
    continuous: true,
    interimResults: true,
    onResult: (transcript: string) => {
      if (manualRef.current) return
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
      manualRef.current = false
      focusField()
    }
    toggle()
  }, [disabled, isSupported, isListening, toggle, focusField])

  const manualChange = (text: string) => {
    if (isListening) {
      manualRef.current = true
      stop()
    }
    valueRef.current = text
    onChange(text)
  }
  return { isListening, isSupported, status, hint: errorHint(error), handleToggle, manualChange, stop }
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
      aria-label={isListening ? t('workflow.text39') : t('workflow.text40')}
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

function ErrorHint({
  hint,
  isListening,
  status,
}: {
  hint: string | null
  isListening: boolean
  status: string
}) {
  if (!hint) {
    return status !== 'idle' ? (
      <div role="status" style={{ marginTop: 4 }}>
        {status === 'starting'
          ? t('workflow.text41')
          : status === 'stopping'
            ? t('workflow.text42')
            : status === 'recognized'
              ? isListening
                ? t('workflow.text43')
                : t('workflow.text44')
              : t('workflow.text45')}
      </div>
    ) : null
  }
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
  voiceDisabled = false,
  onListeningChange,
  stopRequest = 0,
  'aria-label': ariaLabel,
  'aria-describedby': describedBy,
  'aria-invalid': invalid,
  lang = 'de-DE',
  id,
  style,
}: VoiceInputProps) {
  useT()

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const { isListening, isSupported, status, hint, handleToggle, manualChange, stop } = useVoiceField(
    value,
    onChange,
    () => textareaRef.current?.focus(),
    lang,
    (disabled ?? false) || voiceDisabled,
  )

  useEffect(() => {
    onListeningChange?.(isListening)
  }, [isListening, onListeningChange])

  useEffect(() => {
    if (stopRequest > 0) stop()
  }, [stopRequest, stop])

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      manualChange(e.target.value)
    },
    [manualChange],
  )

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
        aria-describedby={describedBy}
        aria-invalid={invalid}
        style={{ ...(isSupported ? { paddingRight: 48 } : {}), ...style }}
      />
      {isSupported && (
        <MicButton
          isListening={isListening}
          disabled={(disabled ?? false) || voiceDisabled}
          onToggle={handleToggle}
        />
      )}
      {!isSupported && <p className="muted">{t('workflow.text46')}</p>}
      <VoiceStyle />
      <ErrorHint hint={hint} isListening={isListening} status={status} />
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
  useT()

  const inputRef = useRef<HTMLInputElement>(null)
  const { isListening, isSupported, status, hint, handleToggle, manualChange } = useVoiceField(
    value,
    onChange,
    () => inputRef.current?.focus(),
    lang,
    disabled ?? false,
  )

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      manualChange(e.target.value)
    },
    [manualChange],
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
      <ErrorHint hint={hint} isListening={isListening} status={status} />
    </div>
  )
}
