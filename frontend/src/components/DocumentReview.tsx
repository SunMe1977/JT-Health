import { t, useT } from '../i18n'
import { useState, type ReactNode } from 'react'
import './Workflow.css'

export function DocumentReview({
  source,
  children,
  onSaveDraft,
}: {
  source: string
  children: ReactNode
  onSaveDraft?: () => Promise<boolean>
}) {
  useT()

  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState('')
  const save = async () => {
    if (!onSaveDraft || saving) return
    setSaving(true)
    try {
      const saved = await onSaveDraft()
      setMessage(saved ? t('workflow.text68') : t('workflow.text69'))
    } catch {
      setMessage(t('workflow.text70'))
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="workflow-review">
      <section aria-label={t('workflow.text71')}>
        <details open className="workflow-source-panel">
          <summary>{t('workflow.text72')}</summary>
          <div className="workflow-source" tabIndex={0} role="region" aria-label={t('workflow.text73')}>
            {source || t('workflow.text74')}
          </div>
        </details>
      </section>
      <section aria-label={t('workflow.text75')}>
        <h3>{t('workflow.text75')}</h3>
        <p className="muted">{t('workflow.text76')}</p>
        {children}
        {onSaveDraft && (
          <button className="secondary" disabled={saving} onClick={() => void save()}>
            {saving ? t('workflow.text77') : t('workflow.text78')}
          </button>
        )}
        {message && <p role="status">{message}</p>}
      </section>
    </div>
  )
}
