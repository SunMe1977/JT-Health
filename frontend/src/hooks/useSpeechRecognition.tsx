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
  const recognitionRef = useRef<SpeechRecognition | null>(null)
  const finalTranscriptRef = useRef('')
  const listeningRef = useRef(false)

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
      onResultRef.current?.(finalTranscriptRef.current + interimTranscript, hasFinal)
    }

    recognition.onerror = (event) => {
      const code = event.error ?? 'unknown'
      onErrorRef.current?.(code)
      // Voruebergehend/benutzerseitig: kein Fehlerstatus, weiter geht's.
      if (code === 'no-speech' || code === 'aborted') return
      setError(code)
      listeningRef.current = false
      setIsListening(false)
      finalTranscriptRef.current = ''
    }

    recognition.onend = () => {
      listeningRef.current = false
      setIsListening(false)
    }

    recognition.onstart = () => {
      listeningRef.current = true
      setIsListening(true)
      setError(null)
    }

    recognitionRef.current = recognition

    return () => {
      recognitionRef.current = null
      try {
        recognition.abort()
      } catch {
        // Bereits beendet — nichts zu tun.
      }
    }
  }, [lang, continuous, interimResults])

  const start = useCallback(() => {
    const recognition = recognitionRef.current
    if (!recognition || listeningRef.current) return
    try {
      // Jede Sitzung beginnt mit leerem Transkript (kein Ueberlauf aus
      // frueheren Sitzungen bei continuous=true).
      finalTranscriptRef.current = ''
      setError(null)
      recognition.start()
      // onstart bestaetigt; optimistisch schon hier fuer sofortiges Feedback.
      listeningRef.current = true
      setIsListening(true)
    } catch {
      listeningRef.current = false
      setIsListening(false)
    }
  }, [])

  const stop = useCallback(() => {
    const recognition = recognitionRef.current
    if (!recognition) return
    try {
      recognition.stop()
    } catch {
      // War nicht aktiv — nichts zu tun.
    }
    listeningRef.current = false
    setIsListening(false)
  }, [])

  const toggle = useCallback(() => {
    if (listeningRef.current) {
      stop()
    } else {
      start()
    }
  }, [start, stop])

  const abort = useCallback(() => {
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
    finalTranscriptRef.current = ''
  }, [])

  return { isListening, isSupported, error, start, stop, toggle, abort }
}
