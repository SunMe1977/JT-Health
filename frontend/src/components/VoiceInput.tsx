import { useCallback, useRef } from 'react'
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
  const hasUserInput = useRef(false)

  const { isListening, isSupported, start, stop } = useSpeechRecognition({
    lang,
    continuous: true,
    interimResults: true,
    onResult: (transcript: string) => {
      if (transcript.trim()) {
        onChange(transcript)
        if (!hasUserInput.current) {
          hasUserInput.current = true
        }
      }
    },
    onError: (error: string) => {
      if (error !== 'no-speech' && error !== 'aborted') {
        console.warn('Speech recognition error:', error)
      }
    },
  })

  const handleStart = useCallback(() => {
    if (disabled || !isSupported) return
    textareaRef.current?.focus()
    start()
  }, [disabled, isSupported, start])

  const handleStop = useCallback(() => {
    stop()
  }, [stop])

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLTextAreaElement>) => {
      onChange(e.target.value)
      hasUserInput.current = true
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
      <button
        type="button"
        onMouseDown={handleStart}
        onMouseUp={handleStop}
        onMouseLeave={handleStop}
        onTouchStart={handleStart}
        onTouchEnd={handleStop}
        disabled={disabled}
        aria-label={isListening ? 'Spracherkennung stoppen' : 'Spracherkennung starten'}
        aria-pressed={isListening}
        style={{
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
        }}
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
  const hasUserInput = useRef(false)

  const { isListening, isSupported, start, stop } = useSpeechRecognition({
    lang,
    continuous: true,
    interimResults: true,
    onResult: (transcript: string) => {
      if (transcript.trim()) {
        onChange(transcript)
        if (!hasUserInput.current) {
          hasUserInput.current = true
        }
      }
    },
    onError: (error: string) => {
      if (error !== 'no-speech' && error !== 'aborted') {
        console.warn('Speech recognition error:', error)
      }
    },
  })

  const handleStart = useCallback(() => {
    if (disabled || !isSupported) return
    inputRef.current?.focus()
    start()
  }, [disabled, isSupported, start])

  const handleStop = useCallback(() => {
    stop()
  }, [stop])

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      onChange(e.target.value)
      hasUserInput.current = true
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
      <button
        type="button"
        onMouseDown={handleStart}
        onMouseUp={handleStop}
        onMouseLeave={handleStop}
        onTouchStart={handleStart}
        onTouchEnd={handleStop}
        disabled={disabled}
        aria-label={isListening ? 'Spracherkennung stoppen' : 'Spracherkennung starten'}
        aria-pressed={isListening}
        style={{
          position: 'absolute',
          right: 8,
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
        }}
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
    </div>
  )
}
