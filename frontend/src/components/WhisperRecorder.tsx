import { useEffect, useRef, useState } from 'react'
import { api } from '../api'

/** Audio stays in memory until explicit upload; every microphone track is released. */
export function WhisperRecorder({
  patientId,
  disabled,
  onAppend,
  onActiveChange,
}: {
  patientId: number
  disabled: boolean
  onAppend: (text: string) => void
  onActiveChange: (active: boolean) => void
}) {
  const [phase, setPhase] = useState<'idle' | 'permission' | 'recording' | 'ready' | 'upload'>('idle')
  const [blob, setBlob] = useState<Blob | null>(null)
  const [url, setUrl] = useState('')
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const recorder = useRef<MediaRecorder | null>(null)
  const stream = useRef<MediaStream | null>(null)
  const mounted = useRef(true)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const upload = useRef<AbortController | null>(null)
  const attempt = useRef(0)
  const activeCallback = useRef(onActiveChange)
  activeCallback.current = onActiveChange
  const active = phase === 'permission' || phase === 'recording' || phase === 'upload'
  useEffect(() => {
    activeCallback.current(active)
  }, [active])
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      attempt.current++
      clearTimeout(timer.current)
      upload.current?.abort()
      if (recorder.current?.state === 'recording') recorder.current.stop()
      stream.current?.getTracks().forEach((track) => track.stop())
      activeCallback.current(false)
    }
  }, [])
  useEffect(() => {
    if (!blob) {
      setUrl('')
      return
    }
    const objectUrl = URL.createObjectURL(blob)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [blob])
  const start = async () => {
    const token = ++attempt.current
    setError('')
    setText('')
    setBlob(null)
    setPhase('permission')
    timer.current = setTimeout(() => {
      if (token !== attempt.current) return
      attempt.current++
      setPhase('idle')
      setError('Mikrofonfreigabe dauert zu lange. Bitte erneut versuchen.')
    }, 15000)
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined')
        throw new Error('Audioaufnahme wird von diesem Browser nicht unterstützt.')
      const input = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!mounted.current || token !== attempt.current) {
        input.getTracks().forEach((track) => track.stop())
        return
      }
      clearTimeout(timer.current)
      stream.current = input
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((type) =>
        MediaRecorder.isTypeSupported(type),
      )
      const instance = new MediaRecorder(input, mimeType ? { mimeType } : undefined)
      recorder.current = instance
      const chunks: Blob[] = []
      let bytes = 0
      instance.ondataavailable = (event) => {
        if (event.data.size) {
          chunks.push(event.data)
          bytes += event.data.size
        }
        if (bytes > 10 * 1024 * 1024 && instance.state === 'recording') instance.stop()
      }
      instance.onstop = () => {
        clearTimeout(timer.current)
        input.getTracks().forEach((track) => track.stop())
        if (!mounted.current) return
        const recording = new Blob(chunks, { type: instance.mimeType })
        if (!recording.size || recording.size > 10 * 1024 * 1024) {
          setError('Aufnahme leer oder größer als 10 MB. Bitte erneut aufnehmen.')
          setPhase('idle')
          return
        }
        setBlob(recording)
        setPhase('ready')
      }
      instance.onerror = () => {
        input.getTracks().forEach((track) => track.stop())
        clearTimeout(timer.current)
        if (mounted.current) {
          setPhase('idle')
          setError('Audioaufnahme fehlgeschlagen.')
        }
      }
      instance.start(1000)
      setPhase('recording')
      timer.current = setTimeout(() => {
        if (instance.state === 'recording') instance.stop()
      }, 120000)
    } catch (cause) {
      stream.current?.getTracks().forEach((track) => track.stop())
      if (!mounted.current || token !== attempt.current) return
      clearTimeout(timer.current)
      setPhase('idle')
      setError(cause instanceof Error ? cause.message : 'Mikrofon nicht verfügbar.')
    }
  }
  const transcribe = async () => {
    if (!blob || phase === 'upload') return
    const controller = new AbortController()
    upload.current = controller
    setPhase('upload')
    setError('')
    try {
      const result = await api.transcribe(patientId, blob, controller.signal)
      if (!mounted.current) return
      setText(result.text)
      if (!result.text.trim()) setError('Keine Sprache erkannt. Aufnahme prüfen und erneut versuchen.')
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : 'Transkription fehlgeschlagen.')
    } finally {
      if (mounted.current) setPhase('ready')
    }
  }
  return (
    <details>
      <summary>Whisper-Diktat auf dem Praxisserver</summary>
      <p>
        Maximal zwei Minuten. Audio bleibt bis „Transkribieren“ im Browser und wird auf dem eigenen Server
        verarbeitet. Die Aufnahme wird nicht dauerhaft gespeichert.
      </p>
      <p role="status">
        {phase === 'permission'
          ? 'Mikrofonfreigabe ausstehend …'
          : phase === 'recording'
            ? 'Aufnahme läuft …'
            : phase === 'upload'
              ? 'Audio wird transkribiert …'
              : 'Bereit'}
      </p>
      <button className="secondary" disabled={disabled || active} onClick={() => void start()}>
        {blob ? 'Neu aufnehmen' : 'Audio aufnehmen'}
      </button>
      {phase === 'recording' && <button onClick={() => recorder.current?.stop()}>Aufnahme beenden</button>}
      {url && <audio controls src={url} aria-label="Aufnahmevorschau" />}
      {blob && (
        <button disabled={disabled || active} onClick={() => void transcribe()}>
          Transkribieren
        </button>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {text && (
        <>
          <label>
            Transkript prüfen
            <textarea value={text} onChange={(event) => setText(event.target.value)} />
          </label>
          <button
            disabled={disabled || active || !text.trim()}
            onClick={() => {
              onAppend(text.trim())
              setText('')
              setBlob(null)
            }}
          >
            Transkript an Notiz anhängen
          </button>
        </>
      )}
      {blob && (
        <button
          className="secondary"
          disabled={active}
          onClick={() => {
            setBlob(null)
            setText('')
            setError('')
          }}
        >
          Aufnahme verwerfen
        </button>
      )}
    </details>
  )
}
