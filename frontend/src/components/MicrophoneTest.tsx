import { t, useT } from '../i18n'
import { useEffect, useRef, useState } from 'react'

export function MicrophoneTest({
  disabled = false,
  onActiveChange,
}: {
  disabled?: boolean
  onActiveChange: (active: boolean) => void
}) {
  useT()

  const [active, setActive] = useState(false)
  const [level, setLevel] = useState(0)
  const [message, setMessage] = useState('')
  const cleanupRef = useRef<() => void>(() => {})
  const generation = useRef(0)
  const mounted = useRef(true)

  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      generation.current++
      cleanupRef.current()
    }
  }, [])

  const stop = () => {
    generation.current++
    cleanupRef.current()
    setActive(false)
    setLevel(0)
    onActiveChange(false)
  }

  const start = async () => {
    const token = ++generation.current
    let stream: MediaStream | undefined
    let context: AudioContext | undefined
    let frame = 0
    let timer: ReturnType<typeof setTimeout> | undefined
    cleanupRef.current = () => {
      if (timer) clearTimeout(timer)
      cancelAnimationFrame(frame)
      stream?.getTracks().forEach((track) => track.stop())
      if (context && context.state !== 'closed') void context.close().catch(() => {})
    }
    setActive(true)
    onActiveChange(true)
    setMessage(t('workflow.text47'))
    timer = setTimeout(() => {
      if (!mounted.current || token !== generation.current) return
      stop()
      setMessage(t('workflow.text48'))
    }, 15000)
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('unsupported')
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!mounted.current || token !== generation.current) {
        stream.getTracks().forEach((track) => track.stop())
        return
      }
      context = new AudioContext()
      await context.resume()
      if (!mounted.current || token !== generation.current) {
        stream.getTracks().forEach((track) => track.stop())
        if (context.state !== 'closed') await context.close()
        return
      }
      const analyser = context.createAnalyser()
      clearTimeout(timer)
      analyser.fftSize = 256
      context.createMediaStreamSource(stream).connect(analyser)
      const samples = new Uint8Array(analyser.fftSize)
      let heard = false
      setMessage(t('workflow.text49'))
      const measure = () => {
        if (!mounted.current || token !== generation.current) return
        analyser.getByteTimeDomainData(samples)
        const rms = Math.sqrt(
          samples.reduce((sum, value) => sum + ((value - 128) / 128) ** 2, 0) / samples.length,
        )
        heard ||= rms > 0.015
        setLevel(Math.min(100, Math.round(rms * 500)))
        frame = requestAnimationFrame(measure)
      }
      measure()
      timer = setTimeout(() => {
        stop()
        setMessage(heard ? t('workflow.text50') : t('workflow.text51'))
      }, 8000)
    } catch (error) {
      if (!mounted.current || token !== generation.current) return
      stop()
      setMessage(
        error instanceof DOMException && error.name === 'NotAllowedError'
          ? t('workflow.text52')
          : error instanceof DOMException && error.name === 'NotFoundError'
            ? t('workflow.text53')
            : error instanceof DOMException && error.name === 'NotReadableError'
              ? t('workflow.text54')
              : t('workflow.text55'),
      )
    }
  }

  return (
    <div className="microphone-test">
      <button
        type="button"
        className="secondary"
        disabled={disabled && !active}
        onClick={() => {
          if (active) {
            stop()
            setMessage(t('workflow.text56'))
          } else void start()
        }}
      >
        {active ? t('workflow.text57') : t('workflow.text58')}
      </button>
      {active && <meter min={0} max={100} value={level} aria-label={t('workflow.text59')} />}
      {message && <p role="status">{message}</p>}
    </div>
  )
}
