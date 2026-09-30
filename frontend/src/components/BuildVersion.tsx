import { t, useT } from '../i18n'
import { useEffect, useRef, useState } from 'react'
import './Workflow.css'

export function BuildVersion() {
  useT()

  const version = import.meta.env.VITE_APP_VERSION ?? t('workflow.text60')
  const [message, setMessage] = useState('')
  const [checking, setChecking] = useState(false)
  const request = useRef<AbortController | null>(null)
  useEffect(
    () => () => {
      request.current?.abort()
      request.current = null
    },
    [],
  )
  const check = async () => {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    const timeout = setTimeout(() => controller.abort(), 8000)
    setChecking(true)
    setMessage('')
    try {
      const response = await fetch(`/version.json?t=${Date.now()}`, {
        cache: 'no-store',
        signal: controller.signal,
      })
      if (!response.ok) throw new Error('version unavailable')
      const current: unknown = await response.json()
      if (
        !current ||
        typeof current !== 'object' ||
        !('version' in current) ||
        typeof current.version !== 'string'
      )
        throw new Error('invalid version')
      if (request.current !== controller) return
      setMessage(current.version === version ? t('workflow.text61') : t('workflow.text62'))
    } catch {
      if (request.current === controller)
        setMessage(controller.signal.aborted ? t('workflow.text63') : t('workflow.text64'))
    } finally {
      clearTimeout(timeout)
      if (request.current === controller) {
        request.current = null
        setChecking(false)
      }
    }
  }
  return (
    <details className="workflow-version">
      <summary aria-label={`App-Version ${version}`}>
        {t('workflow.text65')}
        {version}
      </summary>
      <button type="button" className="secondary" disabled={checking} onClick={() => void check()}>
        {checking ? t('workflow.text66') : t('workflow.text67')}
      </button>
      {message && (
        <p role="status" style={{ whiteSpace: 'normal', maxWidth: 280 }}>
          {message}
        </p>
      )}
    </details>
  )
}
