import { useCallback, useEffect, useRef, useState } from 'react'

type SpeechRecognitionResultItem = {
  transcript: string
}

type SpeechRecognitionResult = {
  isFinal: boolean
  0: SpeechRecognitionResultItem
}

type SpeechRecognitionResultList = {
  length: number
  [index: number]: SpeechRecognitionResult
}

type SpeechRecognitionEvent = {
  results: SpeechRecognitionResultList
  resultIndex: number
}

type SpeechRecognitionErrorEvent = {
  error: string
}

type SpeechRecognition = {
  continuous: boolean
  interimResults: boolean
  lang: string
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((event: SpeechRecognitionEvent) => void) | null
  onerror: ((event: SpeechRecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  onstart: (() => void) | null
}

type UseSpeechRecognitionOptions = {
  lang?: string
  continuous?: boolean
  interimResults?: boolean
  onResult?: (transcript: string, isFinal: boolean) => void
  onError?: (error: string) => void
}

declare global {
  interface Window {
    SpeechRecognition: new () => SpeechRecognition
    webkitSpeechRecognition: new () => SpeechRecognition
  }
}

export function useSpeechRecognition(options: UseSpeechRecognitionOptions = {}) {
  const { lang = 'de-DE', continuous = false, interimResults = true } = options

  const [isListening, setIsListening] = useState(false)
  const [isSupported, setIsSupported] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<
    'idle' | 'starting' | 'listening' | 'recognized' | 'stopping' | 'error'
  >('idle')
  const receivedTextRef = useRef(false)
  const recognitionRef = useRef<SpeechRecognition | null>(null)
  const finalTranscriptRef = useRef('')
  const listeningRef = useRef(false)
  const startTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const clearStartTimer = useCallback(() => {
    if (startTimerRef.current !== null) clearTimeout(startTimerRef.current)
    startTimerRef.current = null
  }, [])

  // Callbacks als Refs nachziehen, damit der Effect unten stabil bleibt:
  // Inline-Closures aendern pro Render ihre Identitaet — wuerden sie als
  // Effect-Abhaengigkeiten dienen, braeche jeder Render (auch onChange aus
  // einem Teilergebnis) die laufende Erkennung per abort() sofort wieder ab.
  const onResultRef = useRef(options.onResult)
  const onErrorRef = useRef(options.onError)
  useEffect(() => {
    onResultRef.current = options.onResult
    onErrorRef.current = options.onError
  })

  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition ?? window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setIsSupported(false)
      return
    }
    setIsSupported(true)
    finalTranscriptRef.current = ''

    const recognition = new SpeechRecognition()
    recognition.continuous = continuous
    recognition.interimResults = interimResults
    recognition.lang = lang

    recognition.onresult = (event) => {
      // Nur neue Ergebnisse ab resultIndex verarbeiten — die Liste enthaelt
      // sonst bei jedem Event alle bisherigen Treffer erneut (Text-Dopplung).
      let interimTranscript = ''
      let hasFinal = false
      const startIndex = event.resultIndex ?? 0
      for (let i = startIndex; i < event.results.length; i++) {
        const result = event.results[i]
        const transcript = result[0]?.transcript ?? ''
        if (result.isFinal) {
          finalTranscriptRef.current += transcript
          hasFinal = true
        } else {
          interimTranscript += transcript
        }
      }
      if ((finalTranscriptRef.current + interimTranscript).trim()) {
        receivedTextRef.current = true
        setStatus('recognized')
      }
      onResultRef.current?.(finalTranscriptRef.current + interimTranscript, hasFinal)
    }

    recognition.onerror = (event) => {
      clearStartTimer()
      const code = event.error ?? 'unknown'
      onErrorRef.current?.(code)
      // Ein bewusstes Abbrechen braucht keinen Fehlerhinweis.
      if (code === 'aborted') return
      setError(code)
      setStatus('error')
      listeningRef.current = false
      setIsListening(false)
      finalTranscriptRef.current = ''
    }

    recognition.onend = () => {
      clearStartTimer()
      listeningRef.current = false
      setIsListening(false)
      setStatus((current) =>
        current === 'error' ? current : receivedTextRef.current ? 'recognized' : 'idle',
      )
    }

    recognition.onstart = () => {
      clearStartTimer()
      listeningRef.current = true
      setIsListening(true)
      setError(null)
      setStatus('listening')
    }

    recognitionRef.current = recognition

    return () => {
      clearStartTimer()
      recognitionRef.current = null
      recognition.onstart = null
      recognition.onend = null
      recognition.onerror = null
      recognition.onresult = null
      try {
        recognition.abort()
      } catch {
        // Bereits beendet — nichts zu tun.
      }
    }
  }, [lang, continuous, interimResults, clearStartTimer])

  const start = useCallback(() => {
    const recognition = recognitionRef.current
    if (!recognition || listeningRef.current) return
    if (window.isSecureContext === false) {
      setError('insecure-context')
      setStatus('error')
      return
    }
    try {
      // Jede Sitzung beginnt mit leerem Transkript (kein Ueberlauf aus
      // frueheren Sitzungen bei continuous=true).
      finalTranscriptRef.current = ''
      receivedTextRef.current = false
      setError(null)
      setStatus('starting')
      // onstart bestaetigt; optimistisch schon hier fuer sofortiges Feedback.
      listeningRef.current = true
      setIsListening(true)
      startTimerRef.current = setTimeout(() => {
        startTimerRef.current = null
        listeningRef.current = false
        setIsListening(false)
        setError('start-timeout')
        setStatus('error')
        try {
          recognition.abort()
        } catch {
          // Der Dienst hat die Aufnahme nicht gestartet.
        }
      }, 10000)
      recognition.start()
    } catch (cause) {
      clearStartTimer()
      listeningRef.current = false
      setIsListening(false)
      const code =
        cause instanceof DOMException && (cause.name === 'NotAllowedError' || cause.name === 'SecurityError')
          ? 'not-allowed'
          : 'start-failed'
      setError(code)
      setStatus('error')
      onErrorRef.current?.(code)
    }
  }, [clearStartTimer])

  const stop = useCallback(() => {
    clearStartTimer()
    const recognition = recognitionRef.current
    if (!recognition) return
    try {
      setStatus('stopping')
      startTimerRef.current = setTimeout(() => {
        startTimerRef.current = null
        listeningRef.current = false
        setIsListening(false)
        setStatus(receivedTextRef.current ? 'recognized' : 'idle')
        try {
          recognition.abort()
        } catch {
          /* Already stopped. */
        }
      }, 5000)
      recognition.stop()
    } catch {
      clearStartTimer()
      listeningRef.current = false
      setIsListening(false)
      setStatus(receivedTextRef.current ? 'recognized' : 'idle')
    }
  }, [clearStartTimer])

  const toggle = useCallback(() => {
    if (listeningRef.current) {
      stop()
    } else {
      start()
    }
  }, [start, stop])

  const abort = useCallback(() => {
    clearStartTimer()
    const recognition = recognitionRef.current
    if (recognition) {
      try {
        recognition.abort()
      } catch {
        // Bereits beendet — nichts zu tun.
      }
    }
    listeningRef.current = false
    setIsListening(false)
    setStatus('idle')
    finalTranscriptRef.current = ''
  }, [clearStartTimer])

  return { isListening, isSupported, error, status, start, stop, toggle, abort }
}
