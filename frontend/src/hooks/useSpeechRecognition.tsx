import { useCallback, useEffect, useRef, useState } from 'react'

type SpeechRecognition = {
  continuous: boolean
  interimResults: boolean
  lang: string
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((event: { results: SpeechRecognitionResultList }) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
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
  const { lang = 'de-DE', continuous = false, interimResults = true, onResult, onError } = options

  const [isListening, setIsListening] = useState(false)
  const [isSupported, setIsSupported] = useState(false)
  const recognitionRef = useRef<SpeechRecognition | null>(null)
  const finalTranscriptRef = useRef('')

  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition ?? window.webkitSpeechRecognition
    if (!SpeechRecognition) {
      setIsSupported(false)
      return
    }
    setIsSupported(true)

    const recognition = new SpeechRecognition()
    recognition.continuous = continuous
    recognition.interimResults = interimResults
    recognition.lang = lang

    recognition.onresult = (event) => {
      let interimTranscript = ''
      for (let i = event.results.length - 1; i >= 0; i--) {
        const result = event.results[i]
        if (result.isFinal) {
          finalTranscriptRef.current += result[0].transcript
        } else {
          interimTranscript += result[0].transcript
        }
      }
      const fullTranscript = finalTranscriptRef.current + interimTranscript
      onResult?.(fullTranscript, false)
    }

    recognition.onerror = (event) => {
      onError?.(event.error)
      if (event.error !== 'no-speech' && event.error !== 'aborted') {
        setIsListening(false)
        finalTranscriptRef.current = ''
      }
    }

    recognition.onend = () => {
      setIsListening(false)
      if (!continuous) {
        finalTranscriptRef.current = ''
      }
    }

    recognitionRef.current = recognition

    return () => {
      recognition.abort()
    }
  }, [lang, continuous, interimResults, onResult, onError])

  const start = useCallback(() => {
    if (!recognitionRef.current || isListening) return
    try {
      if (!continuous) {
        finalTranscriptRef.current = ''
      }
      recognitionRef.current.start()
      setIsListening(true)
    } catch {
      setIsListening(false)
    }
  }, [isListening, continuous])

  const stop = useCallback(() => {
    if (!recognitionRef.current || !isListening) return
    recognitionRef.current.stop()
  }, [isListening])

  const abort = useCallback(() => {
    if (!recognitionRef.current) return
    recognitionRef.current.abort()
    setIsListening(false)
    finalTranscriptRef.current = ''
  }, [])

  return { isListening, isSupported, start, stop, abort }
}
