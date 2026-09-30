import { NoteTemplate } from './NoteTemplate'
import { WhisperRecorder } from './WhisperRecorder'
import { t, useT, getLang, LOCALES } from '../i18n'
import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { Modal } from '../ui'
import { useNoteDraft } from '../hooks/useNoteDraft'
import { MicrophoneTest } from './MicrophoneTest'
import { VoiceTextarea } from './VoiceInput'
import { DraftManager } from './DraftManager'
import './Workflow.css'

export function NoteComposer({
  storageKey,
  patientId,
  patientName,
  canGenerate,
  onClose,
  onSaved,
}: {
  storageKey: string
  patientId: number
  patientName: string
  canGenerate: boolean
  onClose: () => void
  onSaved: (body: string, prepareDocument: boolean) => void
}) {
  useT()

  const draft = useNoteDraft(storageKey)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [discarding, setDiscarding] = useState(false)
  const [listening, setListening] = useState(false)
  const [whisperActive, setWhisperActive] = useState(false)
  const [testing, setTesting] = useState(false)
  const [online, setOnline] = useState(() => navigator.onLine)
  const [discarded, setDiscarded] = useState<string | null>(null)
  const [stopRequest, setStopRequest] = useState(0)
  const [closing, setClosing] = useState(false)
  const [copyMessage, setCopyMessage] = useState('')
  const [copying, setCopying] = useState(false)
  const [savedOnServer, setSavedOnServer] = useState<{ body: string; prepareDocument: boolean } | null>(null)
  const saving = useRef(false)
  const mounted = useRef(true)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
  useEffect(() => {
    if (!(draft.storageError || draft.conflict || saving.current) || (!draft.text && !savedOnServer)) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [draft.storageError, draft.conflict, draft.text, savedOnServer, busy])

  const close = async () => {
    if (saving.current || whisperActive) return
    if (listening) {
      setClosing(true)
      setStopRequest((value) => value + 1)
      return
    }
    if (!(await draft.flush()) && !savedOnServer) {
      setError(t('workflow.text0'))
      return
    }
    if (savedOnServer) {
      if (draft.conflict) {
        // Another tab owns the newer draft: preserve it, this note is already saved.
        onSaved(savedOnServer.body, savedOnServer.prepareDocument)
      } else if (await draft.update('')) onSaved(savedOnServer.body, savedOnServer.prepareDocument)
      return
    }
    if (draft.conflict) {
      setError(t('workflow.text0'))
      return
    }
    if (draft.storageError && draft.text) {
      setError(t('workflow.text1'))
      return
    }
    onClose()
  }

  const closeRef = useRef(close)
  closeRef.current = close
  useEffect(() => {
    if (closing && !listening) {
      setClosing(false)
      void closeRef.current()
    }
  }, [closing, listening])

  const save = async (prepareDocument: boolean) => {
    if (
      saving.current ||
      savedOnServer ||
      !draft.text.trim() ||
      listening ||
      testing ||
      whisperActive ||
      !online ||
      draft.conflict ||
      draft.text.trim().length > 10000
    )
      return
    saving.current = true
    setBusy(true)
    setError(null)
    const body = draft.text.trim()
    try {
      if (!(await draft.update(body))) return
      await api.addNote(patientId, body, draft.requestKeyNow())
      if (!(await draft.update(''))) {
        if (mounted.current) {
          setSavedOnServer({ body, prepareDocument })
          setError(t('workflow.text2'))
        }
        return
      }
      if (mounted.current) onSaved(body, prepareDocument)
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : t('workflow.text3'))
    } finally {
      saving.current = false
      if (mounted.current) setBusy(false)
    }
  }

  const saveRef = useRef(save)
  saveRef.current = save
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !event.isComposing) {
        event.preventDefault()
        void saveRef.current(false)
      }
    }
    const field = document.getElementById('note-composer-text')
    field?.addEventListener('keydown', shortcut)
    return () => field?.removeEventListener('keydown', shortcut)
  }, [])

  const cannotSave =
    busy ||
    savedOnServer !== null ||
    listening ||
    testing ||
    whisperActive ||
    !draft.text.trim() ||
    !online ||
    draft.conflict ||
    draft.pending ||
    draft.text.trim().length > 10000
  const savedTime =
    draft.savedAt && Number.isFinite(Date.parse(draft.savedAt))
      ? new Date(draft.savedAt).toLocaleString(LOCALES[getLang()])
      : null

  return (
    <Modal
      title={t('workflow.text5')}
      onClose={close}
      initialFocusSelector="#note-composer-text"
      footer={
        <div className="workflow-actions workflow-note-actions">
          <button
            disabled={cannotSave}
            aria-keyshortcuts="Control+Enter Meta+Enter"
            onClick={() => void save(false)}
          >
            {busy ? t('workflow.text21') : t('workflow.text22')}
          </button>
          {canGenerate && (
            <button className="secondary" disabled={cannotSave} onClick={() => void save(true)}>
              {t('workflow.text23')}
            </button>
          )}
          <button className="secondary" disabled={busy || whisperActive} onClick={close}>
            {t('workflow.text24')}
          </button>
        </div>
      }
    >
      <p className="muted">{patientName}</p>
      <label htmlFor="note-composer-text">{t('workflow.text6')}</label>
      <VoiceTextarea
        id="note-composer-text"
        aria-label={t('workflow.text6')}
        aria-describedby="note-count note-storage-status"
        aria-invalid={draft.text.trim().length > 10000}
        value={draft.text}
        onChange={(value) => {
          draft.update(value)
          setDiscarded(null)
        }}
        disabled={busy || savedOnServer !== null}
        voiceDisabled={testing || whisperActive}
        onListeningChange={setListening}
        stopRequest={stopRequest}
        placeholder={t('workflow.text7')}
        style={{ minHeight: 180 }}
      />
      <p id="note-count" role={draft.text.trim().length > 10000 ? 'alert' : undefined}>
        {draft.text.trim().length}
        {t('workflow.text8')}
        {draft.text.trim().length > 10000 ? t('workflow.text9') : ''}
      </p>
      <p id="note-storage-status" className="muted" role="status" aria-busy={draft.pending}>
        {draft.conflict
          ? t('workflow.text10')
          : draft.pending
            ? t('workflow.savingLocally')
            : draft.storageError
              ? t('workflow.text11')
              : draft.text
                ? t('workflow.text12')
                : t('workflow.text13')}
      </p>
      {savedTime && !draft.pending && !draft.storageError && !draft.conflict && (
        <p className="muted">
          {t('workflow.text14')}
          <time dateTime={draft.savedAt!}>{savedTime}</time>
        </p>
      )}
      {draft.storageError && !draft.conflict && (
        <button
          className="secondary"
          disabled={busy || draft.pending}
          onClick={async () => {
            if (await draft.update(draft.text)) setError(null)
          }}
        >
          {t('workflow.retryLocal')}
        </button>
      )}
      <button
        className="secondary"
        disabled={!draft.text || copying}
        onClick={async () => {
          setCopying(true)
          try {
            if (!navigator.clipboard?.writeText) throw new Error('clipboard unavailable')
            await navigator.clipboard.writeText(draft.text)
            setCopyMessage(t('workflow.copied'))
          } catch {
            const field = document.getElementById('note-composer-text') as HTMLTextAreaElement | null
            field?.focus()
            field?.select()
            setCopyMessage(t('workflow.copyManually'))
          } finally {
            setCopying(false)
          }
        }}
      >
        {t('workflow.copyText')}
      </button>
      {copyMessage && <p role="status">{copyMessage}</p>}
      {!online && <p role="status">{t('workflow.text15')}</p>}
      {draft.conflict && !savedOnServer && (
        <div className="hint-bar" role="alert">
          <p>{t('workflow.text16')}</p>
          <button
            disabled={draft.pending}
            onClick={() => {
              draft.loadLatest()
              setError(null)
              setDiscarded(null)
            }}
          >
            {t('workflow.text17')}
          </button>
          <button
            className="secondary"
            disabled={draft.pending}
            onClick={async () => {
              if (await draft.update(draft.text, true)) setError(null)
            }}
          >
            {t('workflow.text18')}
          </button>
        </div>
      )}
      <NoteTemplate
        disabled={busy || listening || whisperActive || savedOnServer !== null || draft.conflict}
        onAppend={(text) => {
          void draft.update([draft.text, text].filter(Boolean).join('\n\n'))
        }}
      />
      <WhisperRecorder
        patientId={patientId}
        disabled={busy || listening || testing || savedOnServer !== null || draft.conflict}
        onActiveChange={setWhisperActive}
        onAppend={(text) => {
          void draft.update([draft.text, text].filter(Boolean).join('\n\n'))
        }}
      />
      <MicrophoneTest
        disabled={busy || listening || whisperActive || savedOnServer !== null}
        onActiveChange={setTesting}
      />
      {!busy && !savedOnServer && !listening && (
        <DraftManager
          storageKey={storageKey}
          disabled={draft.pending || testing || whisperActive}
          restore={(version) => draft.update(version.text, true, version.requestKey)}
        />
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {savedOnServer && <button onClick={close}>{t('workflow.text19')}</button>}
      {listening && <p>{t('workflow.text20')}</p>}
      <p className="muted">{t('workflow.text25')}</p>
      {discarded !== null && !draft.text && (
        <button
          className="secondary"
          onClick={() => {
            draft.update(discarded)
            setDiscarded(null)
            document.getElementById('note-composer-text')?.focus()
          }}
        >
          {t('workflow.text26')}
        </button>
      )}
      {draft.text && !discarding && (
        <button
          className="secondary"
          disabled={busy || listening || testing || whisperActive || draft.conflict}
          onClick={() => setDiscarding(true)}
        >
          {t('workflow.text27')}
        </button>
      )}
      {discarding && (
        <div className="hint-bar">
          <p>{t('workflow.text28')}</p>
          <button
            className="danger"
            onClick={async () => {
              if (await draft.update('')) {
                setDiscarded(draft.text)
                setDiscarding(false)
                setError(null)
              }
            }}
          >
            {t('workflow.text29')}
          </button>
          <button className="secondary" onClick={() => setDiscarding(false)}>
            {t('workflow.text30')}
          </button>
        </div>
      )}
    </Modal>
  )
}
