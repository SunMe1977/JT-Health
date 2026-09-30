import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { canManageDocument, defineAbilitiesFor } from '../abilities'
import { hasPermission } from '../rolePermissions'
import { api, ApiError } from '../api'
import { newIdempotencyKey, sameGenerationPayload, type GenerationPayload } from '../idempotency'
import { useAuth } from '../auth'
import { Avatar, DocCompare, Icon, MarkerChecklist, Modal, Skeleton, ConfirmDialog } from '../ui'
import { VoiceInput, VoiceTextarea } from '../components/VoiceInput'
import { NoteComposer } from '../components/NoteComposer'
import { noteDraftKey } from '../hooks/useNoteDraft'
import { useSourceDraft } from '../hooks/useSourceDraft'
import { DocumentReview } from '../components/DocumentReview'
import { documentStatusLabel, formatDateTime, formatDate, normalizeLineBreaks, todayLocal } from '../format'
import { aiProvenanceSuffix } from '../components/AiProvenance'
import { LOCALES, getLang, t, useT } from '../i18n'
import type { Communication, Document, PatientContact, PatientDetail, PromptOption } from '../types'
import './Patient360.css'

/**
 * Patient 360° — the central clinical workspace for one patient.
 *
 * One coherent page (no jumping between unrelated views) with: Overview,
 * Documentation, AI Assistance, Communication, Activity timeline and a
 * Permissions section. All actions keep their existing handlers and backend
 * enforcement; visibility is additionally gated by the current user's
 * permissions (display-only, never a security boundary).
 */

function isAbort(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { name?: string }).name === 'AbortError'
}

function messageOf(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback
}

/** Enterprise status badges: Draft / Under Review / Edited / Approved / Rejected. */
function DocBadges({ doc }: { doc: Document }) {
  const edited = doc.content != null && doc.content !== doc.aiDraft
  return (
    <span className="p360-badges">
      {doc.status === 'DRAFT' && (
        <>
          <span className="badge draft">{t('docbadge.draft')}</span>
          <span className="badge pending">{t('docbadge.review')}</span>
        </>
      )}
      {doc.status === 'APPROVED' && <span className="badge approved">{t('docbadge.approved')}</span>}
      {doc.status === 'REJECTED' && <span className="badge rejected">{t('docbadge.rejected')}</span>}
      {edited && (
        <span className="badge action" title={t('docbadge.editedHint')}>
          {t('docbadge.edited')}
        </span>
      )}
    </span>
  )
}

type PatientTab = 'overview' | 'docs' | 'appointments' | 'comm' | 'history' | 'permissions'

const TAB_DEFS: {
  id: PatientTab
  labelKey: string
  icon: 'home' | 'doc' | 'calendar' | 'chat' | 'audit' | 'shield'
}[] = [
  { id: 'overview', labelKey: 'p360.tab.overview', icon: 'home' },
  { id: 'docs', labelKey: 'p360.tab.docs', icon: 'doc' },
  { id: 'appointments', labelKey: 'p360.tab.appointments', icon: 'calendar' },
  { id: 'comm', labelKey: 'p360.tab.comm', icon: 'chat' },
  { id: 'history', labelKey: 'p360.tab.history', icon: 'audit' },
  { id: 'permissions', labelKey: 'p360.tab.permissions', icon: 'shield' },
]

export default function PatientDetail() {
  const { id } = useParams()
  const patientId = Number(id)
  const { user } = useAuth()
  useT()
  const ability = defineAbilitiesFor(user)
  const canGenerate = ability.can('generate', 'Document')
  const canWriteNotes = ability.can('create', 'Note')
  // UX-Gates aus Backend-Permissions (Enforcement liegt im Backend).
  const canApproveCommunication = hasPermission(user, 'COMMUNICATION_CREATE')
  const canSendCommunication = hasPermission(user, 'COMMUNICATION_SEND')
  const canCreateAppointment = hasPermission(user, 'APPOINTMENT_CREATE')
  const canApproveDocs = hasPermission(user, 'DOCUMENT_APPROVE') || hasPermission(user, 'DOCUMENT_REJECT')

  const abortRef = useRef<AbortController | null>(null)

  const [detail, setDetail] = useState<PatientDetail | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const sourceDraft = useSourceDraft(
    `${noteDraftKey(user?.organisation ?? '', user?.username ?? '', patientId)}:source`,
  )
  const notesInput = sourceDraft.text
  const setNotesInput = sourceDraft.update
  const [noteOpen, setNoteOpen] = useState(false)
  const [noteSaved, setNoteSaved] = useState<string | null>(null)
  const [pendingSource, setPendingSource] = useState<string | null>(null)
  const [appointmentAt, setAppointmentAt] = useState(todayLocal())
  const [appointmentReason, setAppointmentReason] = useState('')

  const [generating, setGenerating] = useState(false)
  // Letzter Generierungsversuch: Bei Fehlschlag kann mit GLEICHEM Schlüssel
  // und UNVERÄNDERTEM Inhalt sicher wiederholt werden (serverseitige
  // Idempotenz) — bei geänderten Notizen gibt es automatisch einen neuen.
  const [lastAttempt, setLastAttempt] = useState<{
    key: string
    payload: GenerationPayload
  } | null>(null)
  const [selectedModel, setSelectedModel] = useState('')
  const [promptOptions, setPromptOptions] = useState<PromptOption[]>([])
  const [selectedPromptId, setSelectedPromptId] = useState<number | ''>('')
  const [tab, setTab] = useState<PatientTab>('overview')
  const [activeDoc, setActiveDoc] = useState<Document | null>(null)
  const [editable, setEditable] = useState(false)
  const [docBusy, setDocBusy] = useState(false)
  const [rejectingDoc, setRejectingDoc] = useState<Document | null>(null)
  const [appointmentBusy, setAppointmentBusy] = useState(false)

  const [comms, setComms] = useState<Communication[]>([])
  const [activeComm, setActiveComm] = useState<Communication | null>(null)
  const [letterDoc, setLetterDoc] = useState<Document | null>(null)
  const [commSubject, setCommSubject] = useState('')
  const [commBody, setCommBody] = useState('')
  const [commBusy, setCommBusy] = useState(false)
  const [editingContact, setEditingContact] = useState(false)
  const [contactDraft, setContactDraft] = useState<PatientContact | null>(null)
  const [contactBusy, setContactBusy] = useState(false)
  const canEditContact = hasPermission(user, 'PATIENT_UPDATE')

  const load = (signal?: AbortSignal) => {
    api
      .patient(patientId, signal)
      .then((d) => {
        setDetail(d)
        setLoadError(null)
      })
      .catch((e: unknown) => {
        if (!isAbort(e)) setLoadError(messageOf(e, t('p360.loadError')))
      })
    api
      .communications(patientId, signal)
      .then(setComms)
      .catch(() => undefined)
    // Only admins need model selection; therapists use default provider
    if (ability.can('manage', 'Admin')) {
      api
        .aiModels()
        .then((m) => {
          setSelectedModel(m.defaultModel)
        })
        .catch(() => undefined)
    }
    // Master-Prompt-Auswahl fuer alle mit Generierungsrecht (nur Metadaten, nie Inhalte).
    if (ability.can('generate', 'Document')) {
      api
        .aiPromptOptions()
        .then((options) => {
          setPromptOptions(options)
          const active = options.find((o) => o.active) ?? options[0]
          if (active) setSelectedPromptId(active.id)
        })
        .catch(() => undefined)
    }
  }

  useEffect(() => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    setDetail(null)
    setLoadError(null)
    setActionError(null)
    setAppointmentAt(todayLocal())
    setAppointmentReason('')
    setNoteOpen(false)
    setNoteSaved(null)
    setPendingSource(null)
    setGenerating(false)
    setSelectedModel('')
    setPromptOptions([])
    setSelectedPromptId('')
    setActiveDoc(null)
    setEditable(false)
    setDocBusy(false)
    setRejectingDoc(null)
    setAppointmentBusy(false)
    setComms([])
    setActiveComm(null)
    setCommSubject('')
    setCommBody('')
    setCommBusy(false)
    setEditingContact(false)
    setContactDraft(null)
    setContactBusy(false)

    load(controller.signal)
    return () => controller.abort()
  }, [patientId])

  if (!detail) {
    if (loadError) {
      return (
        <div className="card">
          <div className="error" role="alert">
            {loadError}
          </div>
          <button
            onClick={() => {
              setLoadError(null)
              load(abortRef.current?.signal)
            }}
          >
            Erneut versuchen
          </button>
        </div>
      )
    }
    return <Skeleton lines={6} label={t('p360.loading')} />
  }

  const generate = async (isRetry = false) => {
    const trimmed = notesInput.trim()
    if (!trimmed || generating) return
    setGenerating(true)
    setActionError(null)
    try {
      const canManageModels = hasPermission(user, 'AI_PROVIDER_MANAGE')
      const model = canManageModels ? selectedModel : undefined
      const promptVersionId = selectedPromptId === '' ? undefined : selectedPromptId
      const payload: GenerationPayload = { notes: trimmed, model, promptVersionId }
      // Gleicher Schlüssel nur bei identischem Inhalt (sichere Wiederaufnahme);
      // sonst neuer Auftrag (Server meldet 409 bei Missbrauch).
      const key =
        isRetry && lastAttempt && sameGenerationPayload(lastAttempt.payload, payload)
          ? lastAttempt.key
          : newIdempotencyKey()
      setLastAttempt({ key, payload })
      const doc = await api.generateDocument(patientId, trimmed, model, promptVersionId, key)
      setLastAttempt(null)
      setActiveDoc(doc)
      setEditable(false)
      setNotesInput('')
      load(abortRef.current?.signal)
    } catch (e) {
      if (isAbort(e)) {
        setLastAttempt(null)
      } else if (e instanceof ApiError && e.status === 409) {
        // Auftrag läuft bereits (z. B. zweiter Tab) oder Key-Konflikt:
        // Liste neu laden (fertiges Dokument erscheint), Hinweis zeigen.
        // lastAttempt bleibt für gezieltes Wiederholen erhalten.
        load(abortRef.current?.signal)
        setActionError(messageOf(e, t('p360.docs.genError')))
      } else {
        setActionError(messageOf(e, t('p360.docs.genError')))
      }
    } finally {
      setGenerating(false)
    }
  }

  const approveDoc = async (doc: Document, content?: string) => {
    if (docBusy) return
    setDocBusy(true)
    setActionError(null)
    try {
      await api.approveDocument(patientId, doc.id, content ?? doc.content ?? doc.aiDraft)
      setActiveDoc(null)
      setEditable(false)
      load(abortRef.current?.signal)
    } catch (e) {
      if (!isAbort(e)) setActionError(messageOf(e, t('p360.docs.approveError')))
    } finally {
      setDocBusy(false)
    }
  }

  const rejectDoc = async (doc: Document) => {
    if (docBusy) return
    setDocBusy(true)
    setActionError(null)
    try {
      await api.rejectDocument(patientId, doc.id)
      setActiveDoc(null)
      setEditable(false)
      load(abortRef.current?.signal)
    } catch (e) {
      if (!isAbort(e)) setActionError(messageOf(e, t('p360.docs.rejectError')))
    } finally {
      setDocBusy(false)
    }
  }

  const addAppointment = async () => {
    if (!appointmentAt || appointmentBusy) return
    setAppointmentBusy(true)
    setActionError(null)
    try {
      await api.addAppointment(patientId, appointmentAt, appointmentReason)
      setAppointmentReason('')
      setAppointmentAt(todayLocal())
      load(abortRef.current?.signal)
    } catch (e) {
      if (!isAbort(e)) setActionError(messageOf(e, t('p360.appt.createError')))
    } finally {
      setAppointmentBusy(false)
    }
  }

  const openDocForEdit = (doc: Document) => {
    setActiveDoc(doc)
    setEditable(true)
  }

  const generateComm = async () => {
    if (commBusy) return
    const approved = detail.documents.find((d) => d.status === 'APPROVED')
    if (!approved) return
    setCommBusy(true)
    setActionError(null)
    try {
      const comm = await api.generateCommunication(patientId, approved.id)
      setActiveComm(comm)
      setCommSubject(comm.subject)
      setCommBody(comm.body)
      load(abortRef.current?.signal)
    } catch (e) {
      if (!isAbort(e)) setActionError(messageOf(e, t('p360.comm.genError')))
    } finally {
      setCommBusy(false)
    }
  }

  const openComm = (comm: Communication) => {
    setActiveComm(comm)
    setCommSubject(comm.subject)
    setCommBody(comm.body)
  }

  const approveComm = async (comm?: Communication) => {
    if (commBusy) return
    const target = comm ?? activeComm
    if (!target) return
    setCommBusy(true)
    setActionError(null)
    try {
      const updated = await api.approveCommunication(
        patientId,
        target.id,
        comm ? comm.subject : commSubject,
        comm ? comm.body : commBody,
      )
      setActiveComm(updated)
      setCommSubject(updated.subject)
      setCommBody(updated.body)
      load(abortRef.current?.signal)
    } catch (e) {
      if (!isAbort(e)) setActionError(messageOf(e, t('p360.comm.approveError')))
    } finally {
      setCommBusy(false)
    }
  }

  const sendComm = async (comm?: Communication) => {
    if (commBusy) return
    const target = comm ?? activeComm
    if (!target) return
    setCommBusy(true)
    setActionError(null)
    try {
      await api.sendCommunication(patientId, target.id)
      setActiveComm(null)
      load(abortRef.current?.signal)
    } catch (e) {
      if (!isAbort(e)) setActionError(messageOf(e, t('p360.comm.sendError')))
    } finally {
      setCommBusy(false)
    }
  }

  const commStatusLabel = (status: Communication['status']) =>
    status === 'DRAFT'
      ? t('p360.comm.st.draft')
      : status === 'APPROVED'
        ? t('p360.comm.st.approved')
        : t('p360.comm.st.sent')

  const startContactEdit = () => {
    if (!detail) return
    setContactDraft({
      street: detail.street,
      zipCode: detail.zipCode,
      city: detail.city,
      country: detail.country,
      phone: detail.phone,
      email: detail.email,
      birthDate: detail.birthDate,
      emergencyContactName: detail.emergencyContactName,
      emergencyContactPhone: detail.emergencyContactPhone,
    })
    setEditingContact(true)
  }

  const setContactField = (field: keyof PatientContact, value: string) => {
    setContactDraft((d) => (d == null ? d : { ...d, [field]: value === '' ? null : value }))
  }

  const saveContact = async () => {
    if (!contactDraft || contactBusy) return
    setContactBusy(true)
    setActionError(null)
    try {
      await api.updatePatient(patientId, contactDraft)
      const fresh = await api.patient(patientId)
      setDetail(fresh)
      setEditingContact(false)
      setContactDraft(null)
    } catch (e: unknown) {
      setActionError(messageOf(e, t('p360.contact.saveError')))
    } finally {
      setContactBusy(false)
    }
  }
  const tabOrder = ['overview', 'docs', 'appointments', 'comm', 'history', 'permissions'] as const
  const moveTab = (current: (typeof tabOrder)[number], direction: number) => {
    const next = (tabOrder.indexOf(current) + direction + tabOrder.length) % tabOrder.length
    const nextTab = tabOrder[next]
    setTab(nextTab)
    requestAnimationFrame(() => document.getElementById(`patient-tab-${nextTab}`)?.focus())
  }

  /** Contextual action: jump to a section and focus its primary input. */
  const goTo = (next: PatientTab, elementId?: string) => {
    setTab(next)
    if (elementId) {
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          const input = document.getElementById(elementId)
          input?.scrollIntoView({ block: 'center', behavior: 'instant' })
          input?.focus({ preventScroll: true })
        }),
      )
    }
  }

  const prepareNoteDocument = (body: string) => {
    if (notesInput.trim() && notesInput.trim() !== body.trim()) {
      setPendingSource(body)
      return
    }
    setNotesInput(body)
    goTo('docs', 'notes-input')
  }

  // ---- Derived 360° status (display only) ----
  const drafts = detail.documents.filter((d) => d.status === 'DRAFT')
  const approvedDocs = detail.documents.filter((d) => d.status === 'APPROVED')
  const rejectedDocs = detail.documents.filter((d) => d.status === 'REJECTED')
  const pendingComms = comms.filter((c) => c.status === 'DRAFT')
  const approvedComms = comms.filter((c) => c.status === 'APPROVED')
  const upcomingAppointments = detail.appointments
    .filter((a) => new Date(a.occursAt).getTime() >= Date.now() - 60_000)
    .sort((a, b) => new Date(a.occursAt).getTime() - new Date(b.occursAt).getTime())
  const nextAppt = upcomingAppointments[0] ?? null
  const activityTimes = [
    ...detail.documents.map((d) => d.createdAt),
    ...detail.notes.map((n) => n.createdAt),
    ...detail.appointments.map((a) => a.createdAt),
    ...comms.map((c) => c.createdAt),
  ]
  const lastActivity = activityTimes.length ? activityTimes.sort().slice(-1)[0] : null
  const recentEvents = [
    ...detail.appointments.map((a) => ({
      at: a.occursAt,
      badge: 'action' as const,
      label: t('p360.hist.appt'),
      text: `${a.reason ?? t('p360.hist.appt')} · ${t('p360.docs.from', { by: a.createdBy ?? '–' })}`,
    })),
    ...detail.documents.map((d) => ({
      at: d.createdAt,
      badge:
        d.status === 'APPROVED'
          ? ('approved' as const)
          : d.status === 'REJECTED'
            ? ('rejected' as const)
            : ('pending' as const),
      label: t('p360.hist.doc', { status: documentStatusLabel(d.status) }),
      text: `${t('p360.docs.from', { by: d.createdBy ?? '–' })}${d.approvedBy ? ` · ${t('p360.docs.approvedBy', { by: d.approvedBy })}` : ''} · ${aiProvenanceSuffix(d)}`,
    })),
    ...detail.notes.map((n) => ({
      at: n.createdAt,
      badge: 'action' as const,
      label: t('p360.hist.note'),
      text: `${n.body} · ${t('p360.docs.from', { by: n.author ?? '–' })}`,
    })),
    ...comms.map((c) => ({
      at: c.createdAt,
      badge:
        c.status === 'SENT'
          ? ('approved' as const)
          : c.status === 'APPROVED'
            ? ('pending' as const)
            : ('action' as const),
      label: t('p360.hist.comm', { subject: c.subject, status: commStatusLabel(c.status) }),
      text: c.deliveryMethod,
    })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())

  return (
    <>
      <Link className="back-link" to="/patients">
        ← {t('nav.patients')}
      </Link>

      {/* 360° hero: identity + live status badges */}
      <div className="card patient-header p360-hero" style={{ marginBottom: 12 }}>
        <span className="p360-eyebrow">{t('p360.eyebrow')}</span>
        <div className="p360-hero-top" style={{ marginTop: 6 }}>
          <span className="avatar-row">
            <Avatar name={`${detail.firstName} ${detail.lastName}`} size={48} />
            <div>
              <h2 style={{ margin: 0 }}>
                {detail.firstName} {detail.lastName}
              </h2>
              <p className="muted" style={{ margin: 4, fontSize: 14 }}>
                {detail.organisation}
                {lastActivity ? ` · ${t('p360.lastActivity', { when: formatDateTime(lastActivity) })}` : ''}
              </p>
            </div>
          </span>
          <span className="p360-badges" aria-label="Patientenstatus" style={{ marginLeft: 'auto' }}>
            {drafts.length > 0 ? (
              <span className="badge pending">
                {drafts.length === 1
                  ? t('p360.draftsReviewOne')
                  : t('p360.draftsReview', { n: drafts.length })}
              </span>
            ) : (
              <span className="badge approved">{t('p360.docsCurrent')}</span>
            )}
            {pendingComms.length > 0 && (
              <span className="badge action">{t('p360.commsOpen', { n: pendingComms.length })}</span>
            )}
            {nextAppt && (
              <span className="badge action">
                {t('p360.nextAppt', { when: formatDateTime(nextAppt.occursAt) })}
              </span>
            )}
            {rejectedDocs.length > 0 && (
              <span className="badge rejected">{t('p360.rejected', { n: rejectedDocs.length })}</span>
            )}
          </span>
        </div>
      </div>

      {/* Dominant attention: what matters right now */}
      {drafts.length > 0 ? (
        <div className="p360-attention p360-attention-warn" role="status">
          <Icon name="approval" size={22} />
          <div style={{ flex: 1, minWidth: 220 }}>
            <b>
              {drafts.length === 1
                ? t('p360.att.reviewTitle')
                : t('p360.att.reviewTitleMany', { n: drafts.length })}
            </b>
            <div className="muted">
              {t('p360.att.reviewSub')}{' '}
              {t('p360.att.reviewNewest', {
                when: formatDateTime(
                  drafts
                    .map((d) => d.createdAt)
                    .sort()
                    .slice(-1)[0],
                ),
              })}
            </div>
          </div>
          <button onClick={() => goTo('docs')}>
            <Icon name="doc" size={15} />
            {t('p360.att.reviewNow')}
          </button>
        </div>
      ) : pendingComms.length > 0 ? (
        <div className="p360-attention p360-attention-info" role="status">
          <Icon name="chat" size={22} />
          <div style={{ flex: 1, minWidth: 220 }}>
            <b>
              {pendingComms.length === 1
                ? t('p360.att.commTitle')
                : t('p360.att.commTitleMany', { n: pendingComms.length })}
            </b>
            <div className="muted">{t('p360.att.commSub')}</div>
          </div>
          <button onClick={() => goTo('comm')}>{t('p360.att.view')}</button>
        </div>
      ) : (
        <div className="p360-attention p360-attention-ok" role="status">
          <Icon name="check" size={22} />
          <div style={{ flex: 1, minWidth: 220 }}>
            <b>{t('p360.att.calmTitle')}</b>
            <div className="muted">
              {t('p360.att.calmSub', {
                docs: approvedDocs.length,
                notes: detail.notes.length,
                appts: detail.appointments.length,
              })}
            </div>
          </div>
        </div>
      )}

      {/* Contextual actions: common tasks without leaving the workspace */}
      <div className="p360-quickactions" aria-label="Schnellaktionen">
        {canGenerate && (
          <button className="secondary" onClick={() => goTo('docs', 'notes-input')}>
            <Icon name="sparkles" size={14} />
            {t('p360.act.gen')}
          </button>
        )}
        {drafts.length > 0 && canApproveDocs && (
          <button className="secondary" onClick={() => goTo('docs')}>
            <Icon name="approval" size={14} />
            {t('p360.act.review', { n: drafts.length })}
          </button>
        )}
        {canWriteNotes && (
          <button className="secondary" onClick={() => setNoteOpen(true)}>
            <Icon name="plus" size={14} />
            {t('p360.act.note')}
          </button>
        )}
        {canCreateAppointment && (
          <button className="secondary" onClick={() => goTo('appointments', 'appointment-at')}>
            <Icon name="calendar" size={14} />
            {t('p360.act.newAppt')}
          </button>
        )}
        <button className="secondary" onClick={() => goTo('history')}>
          <Icon name="audit" size={14} />
          {t('p360.act.history')}
        </button>
      </div>

      {actionError && (
        <div className="error" role="alert">
          {actionError}
          {lastAttempt && !generating && notesInput.trim() === lastAttempt.payload.notes && (
            <button className="secondary" style={{ marginLeft: 12 }} onClick={() => void generate(true)}>
              Erneut versuchen
            </button>
          )}
          <button className="secondary" style={{ marginLeft: 12 }} onClick={() => setActionError(null)}>
            Schließen
          </button>
        </div>
      )}

      <div className="tabs" role="tablist" aria-label="Patientenbereiche">
        {TAB_DEFS.map((td) => (
          <button
            key={td.id}
            role="tab"
            id={`patient-tab-${td.id}`}
            aria-selected={tab === td.id}
            aria-controls="patient-panel"
            tabIndex={tab === td.id ? 0 : -1}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') moveTab(td.id, 1)
              if (e.key === 'ArrowLeft') moveTab(td.id, -1)
            }}
            className={tab === td.id ? 'active' : ''}
            onClick={() => setTab(td.id)}
          >
            <Icon name={td.icon} size={14} />
            {t(td.labelKey)}
            {td.id === 'docs' && drafts.length > 0 && (
              <span className="badge pending" style={{ marginLeft: 6 }}>
                {drafts.length}
              </span>
            )}
            {td.id === 'comm' && pendingComms.length > 0 && (
              <span className="badge action" style={{ marginLeft: 6 }}>
                {pendingComms.length}
              </span>
            )}
          </button>
        ))}
      </div>

      <div id="patient-panel" role="tabpanel" tabIndex={0}>
        {tab === 'overview' && (
          <>
            <div className="p360-status-grid" aria-label={t('p360.status.drafts')}>
              <div className="p360-status-cell">
                <div className="p360-num">{drafts.length}</div>
                <div className="p360-cap">{t('p360.status.drafts')}</div>
              </div>
              <div className="p360-status-cell">
                <div className="p360-num">{approvedDocs.length}</div>
                <div className="p360-cap">{t('p360.status.approved')}</div>
              </div>
              <div className="p360-status-cell">
                <div className="p360-num">{detail.notes.length}</div>
                <div className="p360-cap">{t('p360.status.notes')}</div>
              </div>
              <div className="p360-status-cell">
                <div className="p360-num">{upcomingAppointments.length}</div>
                <div className="p360-cap">{t('p360.status.upcoming')}</div>
              </div>
              <div className="p360-status-cell">
                <div className="p360-num">{comms.length}</div>
                <div className="p360-cap">{t('p360.status.comms')}</div>
              </div>
            </div>

            <div className="card">
              <div className="patient-row">
                <b>
                  <Icon name="users" size={15} />
                  {t('p360.contact.title')}
                </b>
                {canEditContact && !editingContact && (
                  <button className="secondary" onClick={startContactEdit}>
                    <Icon name="edit" size={14} />
                    {t('p360.contact.edit')}
                  </button>
                )}
              </div>
              {!editingContact ? (
                <dl className="meta-grid" style={{ marginTop: 10 }}>
                  <div>
                    <dt>{t('contact.address')}</dt>
                    <dd>
                      {[detail.street, [detail.zipCode, detail.city].filter(Boolean).join(' ')]
                        .filter((v) => v != null && v !== '')
                        .join(', ') || '–'}
                      {detail.country ? ` · ${detail.country}` : ''}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('contact.phone')}</dt>
                    <dd>{detail.phone ?? '–'}</dd>
                  </div>
                  <div>
                    <dt>{t('contact.email')}</dt>
                    <dd>{detail.email ?? '–'}</dd>
                  </div>
                  <div>
                    <dt>{t('contact.birth')}</dt>
                    <dd>{detail.birthDate ? formatDate(detail.birthDate) : '–'}</dd>
                  </div>
                  <div>
                    <dt>{t('contact.emName')}</dt>
                    <dd>
                      {detail.emergencyContactName ?? '–'}
                      {detail.emergencyContactPhone ? ` · ${detail.emergencyContactPhone}` : ''}
                    </dd>
                  </div>
                </dl>
              ) : (
                contactDraft && (
                  <>
                    <div className="row" style={{ marginTop: 10 }}>
                      <div>
                        <label htmlFor="contact-street">{t('contact.street')}</label>
                        <VoiceInput
                          id="contact-street"
                          value={contactDraft.street ?? ''}
                          onChange={(v) => setContactField('street', v)}
                          aria-label={t('contact.street')}
                        />
                      </div>
                      <div>
                        <label htmlFor="contact-zip">{t('contact.zip')}</label>
                        <VoiceInput
                          id="contact-zip"
                          value={contactDraft.zipCode ?? ''}
                          onChange={(v) => setContactField('zipCode', v)}
                          aria-label={t('contact.zip')}
                        />
                      </div>
                      <div>
                        <label htmlFor="contact-city">{t('contact.city')}</label>
                        <VoiceInput
                          id="contact-city"
                          value={contactDraft.city ?? ''}
                          onChange={(v) => setContactField('city', v)}
                          aria-label={t('contact.city')}
                        />
                      </div>
                      <div>
                        <label htmlFor="contact-country">{t('contact.country')}</label>
                        <VoiceInput
                          id="contact-country"
                          value={contactDraft.country ?? ''}
                          onChange={(v) => setContactField('country', v)}
                          aria-label={t('contact.country')}
                        />
                      </div>
                    </div>
                    <div className="row" style={{ marginTop: 8 }}>
                      <div>
                        <label htmlFor="contact-phone">{t('contact.phone')}</label>
                        <input
                          id="contact-phone"
                          type="tel"
                          value={contactDraft.phone ?? ''}
                          onChange={(e) => setContactField('phone', e.target.value)}
                        />
                      </div>
                      <div>
                        <label htmlFor="contact-email">{t('contact.email')}</label>
                        <input
                          id="contact-email"
                          type="email"
                          value={contactDraft.email ?? ''}
                          onChange={(e) => setContactField('email', e.target.value)}
                        />
                      </div>
                      <div>
                        <label htmlFor="contact-birthdate">{t('contact.birth')}</label>
                        <input
                          id="contact-birthdate"
                          type="date"
                          value={contactDraft.birthDate ?? ''}
                          onChange={(e) => setContactField('birthDate', e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="row" style={{ marginTop: 8 }}>
                      <div>
                        <label htmlFor="contact-emergency-name">{t('contact.emName')}</label>
                        <VoiceInput
                          id="contact-emergency-name"
                          value={contactDraft.emergencyContactName ?? ''}
                          onChange={(v) => setContactField('emergencyContactName', v)}
                          aria-label={t('contact.emName')}
                        />
                      </div>
                      <div>
                        <label htmlFor="contact-emergency-phone">{t('contact.emPhone')}</label>
                        <input
                          id="contact-emergency-phone"
                          type="tel"
                          value={contactDraft.emergencyContactPhone ?? ''}
                          onChange={(e) => setContactField('emergencyContactPhone', e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="row" style={{ marginTop: 12 }}>
                      <button disabled={contactBusy} onClick={() => void saveContact()}>
                        {contactBusy ? t('p360.contact.saving') : t('p360.contact.save')}
                      </button>
                      <button
                        className="secondary"
                        disabled={contactBusy}
                        onClick={() => {
                          setEditingContact(false)
                          setContactDraft(null)
                        }}
                      >
                        {t('p360.contact.cancel')}
                      </button>
                    </div>
                  </>
                )
              )}
            </div>

            {(detail.emergencyContactName || drafts.length > 0 || pendingComms.length > 0) && (
              <div className="p360-important" role="note" aria-label="Wichtige Informationen">
                <b>{t('p360.important')}</b>
                <ul className="p360-cap-list" style={{ marginTop: 4 }}>
                  {detail.emergencyContactName && (
                    <li>
                      {t('p360.important.emergency', {
                        name:
                          detail.emergencyContactPhone != null && detail.emergencyContactPhone !== ''
                            ? `${detail.emergencyContactName} (${detail.emergencyContactPhone})`
                            : (detail.emergencyContactName ?? ''),
                      })}
                    </li>
                  )}
                  {drafts.length > 0 && (
                    <li>
                      {drafts.length === 1
                        ? t('p360.important.draftOne')
                        : t('p360.important.drafts', { n: drafts.length })}{' '}
                      <button
                        className="secondary"
                        style={{ minHeight: 28, padding: '2px 10px', fontSize: 12 }}
                        onClick={() => goTo('docs')}
                      >
                        {t('p360.important.check')}
                      </button>
                    </li>
                  )}
                  {pendingComms.length > 0 && (
                    <li>{t('p360.important.comms', { n: pendingComms.length })}</li>
                  )}
                </ul>
              </div>
            )}

            <h3 className="section-title">
              <Icon name="audit" size={15} />
              {t('p360.recent.title')}
            </h3>
            <div className="card">
              {recentEvents.length === 0 && <p className="muted">{t('p360.recent.none')}</p>}
              {recentEvents.length > 0 && (
                <ul className="timeline">
                  {recentEvents.slice(0, 6).map((e, i) => (
                    <li key={i}>
                      <span className="timeline-time">{formatDateTime(e.at)}</span>
                      <div className="timeline-body">
                        <span className={`badge ${e.badge}`}>{e.label}</span>
                        <span className="timeline-meta">{e.text}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {recentEvents.length > 6 && (
                <button className="secondary" onClick={() => goTo('history')}>
                  {t('p360.recent.all', { n: recentEvents.length })}
                </button>
              )}
            </div>

            <h3 className="section-title">
              <Icon name="edit" size={15} />
              {t('p360.notes.title')}
            </h3>
            <div className="card">
              {detail.notes.length === 0 && <p className="muted">{t('p360.notes.none')}</p>}
              {detail.notes.map((n) => (
                <div key={n.id} style={{ borderBottom: '1px solid var(--border)', padding: '10px 0' }}>
                  <p style={{ margin: 0 }}>{n.body}</p>
                  <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                    {n.author ?? '–'} · {formatDateTime(n.createdAt)}
                  </div>
                  {canGenerate && (
                    <button
                      className="secondary"
                      style={{ marginTop: 8 }}
                      onClick={() => prepareNoteDocument(n.body)}
                    >
                      {t('workflow.prepareFromNote')}
                    </button>
                  )}
                </div>
              ))}
              {canWriteNotes && (
                <button className="secondary" style={{ marginTop: 12 }} onClick={() => setNoteOpen(true)}>
                  Neue Notiz öffnen / Entwurf fortsetzen
                </button>
              )}
              {noteSaved && (
                <div role="status" className="hint-bar">
                  {t('workflow.noteSaved')}
                  {canGenerate && (
                    <button className="secondary" onClick={() => prepareNoteDocument(noteSaved)}>
                      {t('workflow.prepare')}
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'docs' && (
          <>
            {canGenerate && (
              <div className="card ai-gen-card">
                <b>
                  <span className="dot" aria-hidden="true" />
                  {t('p360.docs.genTitle')}
                </b>
                <label htmlFor="notes-input">{t('p360.docs.input')}</label>
                <VoiceTextarea
                  id="notes-input"
                  placeholder={t('p360.docs.inputPh')}
                  value={notesInput}
                  onChange={setNotesInput}
                  disabled={generating}
                  aria-label={t('p360.docs.input')}
                />
                <p role="status">{t(sourceDraft.error ? 'workflow.storageError' : 'workflow.sourceSaved')}</p>
                {notesInput && (
                  <button
                    className="secondary"
                    disabled={generating}
                    onClick={() => {
                      if (window.confirm(t('workflow.confirmDelete'))) setNotesInput('')
                    }}
                  >
                    {t('workflow.deleteSource')}
                  </button>
                )}
                {promptOptions.length > 0 && (
                  <>
                    <label htmlFor="prompt-select" style={{ marginTop: 10 }}>
                      {t('p360.docs.promptLabel')}
                    </label>
                    <select
                      id="prompt-select"
                      value={selectedPromptId}
                      onChange={(e) =>
                        setSelectedPromptId(e.target.value === '' ? '' : Number(e.target.value))
                      }
                      style={{ maxWidth: 480 }}
                    >
                      {promptOptions.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.label}
                          {o.active ? ` ${t('p360.docs.promptDefault')}` : ''}
                        </option>
                      ))}
                    </select>
                  </>
                )}
                <div className="row" style={{ marginTop: 10 }}>
                  <button onClick={() => void generate()} disabled={generating || !notesInput.trim()}>
                    <Icon name="sparkles" size={15} />
                    {generating ? t('p360.docs.generating') : t('p360.docs.create')}
                  </button>
                </div>
                <div className="hint-bar">{t('p360.docs.hint')}</div>
                <ol className="process-steps" aria-label="Ablauf der KI-Dokumentation">
                  <li>{t('p360.docs.step1')}</li>
                  <li>{t('p360.docs.step2')}</li>
                  <li className="human">{t('p360.docs.step3')}</li>
                  <li>{t('p360.docs.step4')}</li>
                </ol>
              </div>
            )}

            {activeDoc && canGenerate && (
              <div className="card" style={{ marginTop: 16, borderColor: 'var(--primary)' }}>
                <div className="patient-row">
                  <b>{t('p360.docs.activeTitle')}</b>
                  <span className="badge action">{t('prov.badge')}</span>
                </div>
                <MarkerChecklist text={activeDoc.content ?? activeDoc.aiDraft} />
                <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
                  {t('p360.docs.createdBy', {
                    when: formatDateTime(activeDoc.createdAt),
                    by: activeDoc.createdBy ?? '–',
                  })}{' '}
                  · {aiProvenanceSuffix(activeDoc)}
                </div>
                <DocumentReview source={activeDoc.sourceNotes}>
                  <VoiceTextarea
                    aria-label={t('p360.docs.draftText')}
                    disabled={!editable}
                    style={{ marginTop: 10, minHeight: 220, background: editable ? '#fff' : '#f8fafc' }}
                    value={activeDoc.content ?? activeDoc.aiDraft}
                    onChange={(content) => setActiveDoc({ ...activeDoc, content })}
                  />
                  <div className="row" style={{ marginTop: 10 }}>
                    <button
                      disabled={docBusy}
                      onClick={() => approveDoc(activeDoc, activeDoc.content ?? activeDoc.aiDraft)}
                    >
                      <Icon name="check" size={15} />
                      {t('p360.docs.approve')}
                    </button>
                    <button className="secondary" disabled={docBusy} onClick={() => setEditable(true)}>
                      <Icon name="edit" size={15} />
                      {t('p360.docs.edit')}
                    </button>
                    <button className="danger" disabled={docBusy} onClick={() => setRejectingDoc(activeDoc)}>
                      <Icon name="x" size={15} />
                      {t('p360.docs.reject')}
                    </button>
                  </div>
                </DocumentReview>
              </div>
            )}

            <h3 className="section-title">
              <Icon name="approval" size={15} />
              {t('p360.docs.reviewTitle', { n: drafts.length })}
            </h3>
            {drafts.length === 0 && <div className="card muted">{t('p360.docs.noDrafts')}</div>}
            <div className="grid">
              {drafts.map((doc) => (
                <DocCard
                  key={doc.id}
                  doc={doc}
                  ability={ability}
                  docBusy={docBusy}
                  onApprove={() => approveDoc(doc)}
                  onEdit={() => openDocForEdit(doc)}
                  onReject={() => rejectDoc(doc)}
                  onPrint={() => setLetterDoc(doc)}
                />
              ))}
            </div>

            <h3 className="section-title">
              <Icon name="doc" size={15} />
              {t('p360.docs.approvedTitle', { n: approvedDocs.length })}
            </h3>
            {approvedDocs.length === 0 && <div className="card muted">{t('p360.docs.noApproved')}</div>}
            <div className="grid">
              {approvedDocs.slice(0, 5).map((doc) => (
                <DocCard
                  key={doc.id}
                  doc={doc}
                  ability={ability}
                  docBusy={docBusy}
                  onApprove={() => approveDoc(doc)}
                  onEdit={() => openDocForEdit(doc)}
                  onReject={() => rejectDoc(doc)}
                  onPrint={() => setLetterDoc(doc)}
                />
              ))}
            </div>
            {approvedDocs.length > 5 && (
              <p className="muted">{t('p360.docs.moreApproved', { n: approvedDocs.length - 5 })}</p>
            )}

            {rejectedDocs.length > 0 && (
              <>
                <h3 className="section-title">
                  <Icon name="x" size={15} />
                  {t('p360.docs.rejectedTitle', { n: rejectedDocs.length })}
                </h3>
                <div className="grid">
                  {rejectedDocs.map((doc) => (
                    <DocCard
                      key={doc.id}
                      doc={doc}
                      ability={ability}
                      docBusy={docBusy}
                      onApprove={() => approveDoc(doc)}
                      onEdit={() => openDocForEdit(doc)}
                      onReject={() => rejectDoc(doc)}
                      onPrint={() => setLetterDoc(doc)}
                    />
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {tab === 'appointments' && (
          <>
            <h3 className="section-title" style={{ marginTop: 0 }}>
              <Icon name="calendar" size={15} />
              {t('p360.appt.title')}
            </h3>
            {nextAppt && (
              <div className="p360-next-appt" role="status">
                <Icon name="calendar" size={20} />
                <div>
                  <b>{t('p360.appt.next', { when: formatDateTime(nextAppt.occursAt) })}</b>
                  <div className="muted">{nextAppt.reason ?? t('p360.appt.noReason')}</div>
                </div>
              </div>
            )}
            <div className="card">
              {detail.appointments.length === 0 && <p className="muted">{t('p360.appt.none')}</p>}
              <div className="table-scroll">
                <table>
                  <tbody>
                    {detail.appointments.map((a) => (
                      <tr key={a.id}>
                        <td style={{ width: 170 }}>{formatDateTime(a.occursAt)}</td>
                        <td>{a.reason ?? '–'}</td>
                        <td className="muted" style={{ width: 160 }}>
                          von {a.createdBy ?? '–'} · {formatDate(a.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="row" style={{ marginTop: 12 }}>
                <label htmlFor="appointment-at" className="sr-only">
                  {t('p360.appt.at')}
                </label>
                <input
                  id="appointment-at"
                  type="datetime-local"
                  value={appointmentAt}
                  onChange={(e) => setAppointmentAt(e.target.value)}
                />
                <label htmlFor="appointment-reason" className="sr-only">
                  {t('p360.appt.reasonPh')}
                </label>
                <VoiceInput
                  id="appointment-reason"
                  style={{ flex: 1 }}
                  placeholder={t('p360.appt.reasonPh')}
                  value={appointmentReason}
                  onChange={setAppointmentReason}
                  aria-label={t('p360.appt.reasonPh')}
                />
                <button className="secondary" onClick={addAppointment} disabled={appointmentBusy}>
                  <Icon name="plus" size={15} />
                  {t('p360.appt.create')}
                </button>
              </div>
            </div>
          </>
        )}

        {tab === 'comm' && (
          <>
            <h3 className="section-title" style={{ marginTop: 0 }}>
              <Icon name="chat" size={15} />
              {t('p360.comm.title')}
            </h3>
            {(pendingComms.length > 0 || approvedComms.length > 0) && (
              <div className="p360-badges" style={{ marginBottom: 10 }}>
                {pendingComms.length > 0 && (
                  <span className="badge action">
                    {pendingComms.length === 1
                      ? t('p360.comm.pendingOne', { n: pendingComms.length })
                      : t('p360.comm.pendingMany', { n: pendingComms.length })}
                  </span>
                )}
                {approvedComms.length > 0 && (
                  <span className="badge pending">
                    {t('p360.comm.approvedUnsent', { n: approvedComms.length })}
                  </span>
                )}
              </div>
            )}
            <div className="card">
              {canGenerate && detail.documents.some((d) => d.status === 'APPROVED') && (
                <div className="row" style={{ marginBottom: 12 }}>
                  <button onClick={generateComm} disabled={commBusy}>
                    <Icon name="sparkles" size={15} />
                    {t('p360.comm.generate')}
                  </button>
                </div>
              )}
              {activeComm && (
                <>
                  <label htmlFor="comm-subject">{t('p360.comm.subject')}</label>
                  <VoiceInput
                    id="comm-subject"
                    value={commSubject}
                    onChange={setCommSubject}
                    aria-label={t('p360.comm.subject')}
                  />
                  <label htmlFor="comm-body">{t('p360.comm.body')}</label>
                  <VoiceTextarea
                    id="comm-body"
                    value={commBody}
                    onChange={setCommBody}
                    aria-label={t('p360.comm.body')}
                    disabled={activeComm.status !== 'DRAFT'}
                  />
                  {activeComm.status === 'DRAFT' && canApproveCommunication && (
                    <div className="row" style={{ marginTop: 10 }}>
                      <button onClick={() => approveComm()} disabled={commBusy}>
                        <Icon name="check" size={15} />
                        {t('p360.docs.approve')}
                      </button>
                    </div>
                  )}
                  {activeComm.status === 'APPROVED' && canSendCommunication && (
                    <div className="row" style={{ marginTop: 10 }}>
                      <button onClick={() => sendComm()} disabled={commBusy}>
                        <Icon name="check" size={15} />
                        {t('p360.comm.send')}
                      </button>
                    </div>
                  )}
                </>
              )}
              {comms.length === 0 && <p className="muted">{t('p360.comm.none')}</p>}
              {comms.map((c) => (
                <div key={c.id} style={{ borderBottom: '1px solid var(--border)', padding: '10px 0' }}>
                  <div className="patient-row">
                    <b>{c.subject}</b>
                    <span className={`badge ${c.status.toLowerCase()}`}>{commStatusLabel(c.status)}</span>
                  </div>
                  <p style={{ margin: '6px 0 0' }}>{c.body}</p>
                  <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                    {c.deliveryMethod}
                    {c.sentAt ? ` · ${formatDateTime(c.sentAt)}` : ''}
                  </div>
                  {(c.status === 'DRAFT' || c.status === 'APPROVED') && (
                    <div className="row" style={{ marginTop: 8 }}>
                      {c.status === 'DRAFT' && canApproveCommunication && (
                        <>
                          <button className="secondary" disabled={commBusy} onClick={() => openComm(c)}>
                            <Icon name="edit" size={15} />
                            {t('p360.docs.edit')}
                          </button>
                          <button disabled={commBusy} onClick={() => approveComm(c)}>
                            <Icon name="check" size={15} />
                            {t('p360.docs.approve')}
                          </button>
                        </>
                      )}
                      {c.status === 'APPROVED' && canSendCommunication && (
                        <button disabled={commBusy} onClick={() => sendComm(c)}>
                          <Icon name="check" size={15} />
                          {t('p360.comm.send')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
        {tab === 'history' && (
          <>
            <h3 className="section-title" style={{ marginTop: 0 }}>
              <Icon name="audit" size={15} />
              {t('p360.hist.title')}
            </h3>
            <div className="p360-badges" style={{ marginBottom: 10 }} aria-label={t('p360.hist.legend')}>
              <span className="badge draft">Draft</span>
              <span className="badge pending">Under Review</span>
              <span className="badge action">Edited</span>
              <span className="badge approved">Approved</span>
              <span className="badge rejected">Rejected</span>
            </div>
            <div className="card">
              {recentEvents.length === 0 && <p className="muted">{t('p360.hist.none')}</p>}
              {recentEvents.length > 0 && (
                <ul className="timeline">
                  {recentEvents.map((e, i) => (
                    <li key={i}>
                      <span className="timeline-time">{formatDateTime(e.at)}</span>
                      <div className="timeline-body">
                        <span className={`badge ${e.badge}`}>{e.label}</span>
                        <span className="timeline-meta">{e.text}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
        {tab === 'permissions' && (
          <>
            <h3 className="section-title" style={{ marginTop: 0 }}>
              <Icon name="shield" size={15} />
              {t('p360.perm.title')}
            </h3>
            <div className="card">
              <p className="muted" style={{ marginTop: 0 }}>
                {t('p360.perm.intro')}
              </p>
              <div
                style={{
                  display: 'grid',
                  gap: 12,
                  gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                }}
              >
                <div>
                  <b>{t('p360.perm.can')}</b>
                  <ul className="p360-cap-list" style={{ marginTop: 4 }}>
                    <li>{t('p360.perm.view')}</li>
                    {canWriteNotes && <li>{t('p360.perm.note')}</li>}
                    {canCreateAppointment && <li>{t('p360.perm.appt')}</li>}
                    {canEditContact && <li>{t('p360.perm.contact')}</li>}
                    {canGenerate && <li>{t('p360.perm.generate')}</li>}
                    {canApproveDocs && <li>{t('p360.perm.approve')}</li>}
                    {canApproveCommunication && <li>{t('p360.perm.commApprove')}</li>}
                    {canSendCommunication && <li>{t('p360.perm.commSend')}</li>}
                  </ul>
                </div>
                <div>
                  <b>{t('p360.perm.cannot')}</b>
                  <ul className="p360-cap-list" style={{ marginTop: 4 }}>
                    {!canWriteNotes && <li>{t('p360.perm.note')}</li>}
                    {!canCreateAppointment && <li>{t('p360.perm.appt')}</li>}
                    {!canEditContact && <li>{t('p360.perm.contact')}</li>}
                    {!canGenerate && <li>{t('p360.docs.genTitle')}</li>}
                    {!canApproveDocs && <li>{t('p360.perm.approve')}</li>}
                    {!canApproveCommunication && <li>{t('p360.perm.commApprove')}</li>}
                    {!canSendCommunication && <li>{t('p360.perm.commSend')}</li>}
                  </ul>
                  {canWriteNotes &&
                    canCreateAppointment &&
                    canEditContact &&
                    canGenerate &&
                    canApproveDocs &&
                    canApproveCommunication &&
                    canSendCommunication && <p className="muted">{t('p360.perm.all')}</p>}
                </div>
              </div>
              <p className="muted" style={{ marginBottom: 0 }}>
                {t('p360.perm.enforced')}
              </p>
            </div>
          </>
        )}
      </div>
      {noteOpen && canWriteNotes && user && (
        <NoteComposer
          key={noteDraftKey(user.organisation, user.username, patientId)}
          storageKey={noteDraftKey(user.organisation, user.username, patientId)}
          patientId={patientId}
          patientName={`${detail.firstName} ${detail.lastName}`}
          canGenerate={canGenerate}
          onClose={() => setNoteOpen(false)}
          onSaved={(body, prepareDocument) => {
            setNoteOpen(false)
            setNoteSaved(body)
            load(abortRef.current?.signal)
            if (prepareDocument) prepareNoteDocument(body)
          }}
        />
      )}
      {pendingSource !== null && (
        <ConfirmDialog
          title={t('workflow.replaceTitle')}
          body={<p>{t('workflow.replaceBody')}</p>}
          confirmLabel={t('workflow.replace')}
          onCancel={() => setPendingSource(null)}
          onConfirm={() => {
            setNotesInput(pendingSource)
            setPendingSource(null)
            goTo('docs', 'notes-input')
          }}
        />
      )}
      {rejectingDoc && (
        <ConfirmDialog
          title={t('p360.reject.title')}
          body={
            <p>
              {t('p360.reject.body', {
                name: `${detail.firstName} ${detail.lastName}`,
              })}
            </p>
          }
          confirmLabel={t('p360.reject.confirm')}
          danger
          busy={docBusy}
          onCancel={() => !docBusy && setRejectingDoc(null)}
          onConfirm={() => {
            void rejectDoc(rejectingDoc)
            setRejectingDoc(null)
          }}
        />
      )}
      {letterDoc && (
        <Modal title={t('p360.letter.title')} onClose={() => setLetterDoc(null)}>
          <div className="print-letter">
            <div className="letter-head">
              <div>
                <b>{detail.organisation}</b>
                <br />
                {t('p360.letter.head')}
              </div>
              <div style={{ textAlign: 'right' }}>
                {new Date().toLocaleDateString(LOCALES[getLang()], {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                })}
              </div>
            </div>
            <b>{t('p360.letter.report')}</b>
            <div className="letter-meta">
              {t('p360.letter.meta', { name: `${detail.firstName} ${detail.lastName}`, id: detail.id })}
              <br />
              Dokumentation #{letterDoc.id} · {documentStatusLabel(letterDoc.status)}
              {letterDoc.approvedBy ? ` · ${t('p360.docs.approvedBy', { by: letterDoc.approvedBy })}` : ''}
            </div>
            <pre className="draft">{normalizeLineBreaks(letterDoc.content ?? letterDoc.aiDraft) || '–'}</pre>
            <div className="letter-sign">
              <div>{t('p360.letter.sign1')}</div>
              <div>{t('p360.letter.sign2', { by: letterDoc.approvedBy ?? letterDoc.createdBy ?? '–' })}</div>
            </div>
          </div>
          <div className="row no-print" style={{ marginTop: 12 }}>
            <button onClick={() => window.print()}>
              <Icon name="print" size={15} />
              {t('p360.letter.print')}
            </button>
            <button className="secondary" onClick={() => setLetterDoc(null)}>
              {t('p360.letter.close')}
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}

/** One documentation card — history content identical to the previous design, plus 360° badges. */
function DocCard({
  doc,
  ability,
  docBusy,
  onApprove,
  onEdit,
  onReject,
  onPrint,
}: {
  doc: Document
  ability: ReturnType<typeof defineAbilitiesFor>
  docBusy: boolean
  onApprove: () => void
  onEdit: () => void
  onReject: () => void
  onPrint: () => void
}) {
  return (
    <div className={`card${doc.status === 'DRAFT' ? ' approval-panel' : ''}`}>
      <div className="patient-row">
        <b>{t('p360.docs.title', { id: doc.id })}</b>
        <span className="p360-badges">
          <span className={`badge ${doc.status.toLowerCase()}`}>{documentStatusLabel(doc.status)}</span>
          <DocBadges doc={doc} />
        </span>
      </div>
      <div className="muted" style={{ fontSize: 12, margin: '6px 0 10px' }}>
        {formatDateTime(doc.createdAt)} · {t('p360.docs.from', { by: doc.createdBy ?? '–' })}
        {doc.approvedBy ? ` · ${t('p360.docs.approvedBy', { by: doc.approvedBy })}` : ''} ·{' '}
        {aiProvenanceSuffix(doc)}
      </div>
      <DocCompare draft={doc.content ?? doc.aiDraft} source={doc.sourceNotes} />
      <MarkerChecklist text={doc.content ?? doc.aiDraft} />
      {doc.status === 'APPROVED' && (
        <div className="row" style={{ marginTop: 10 }}>
          <button className="secondary" onClick={onPrint}>
            <Icon name="print" size={15} />
            {t('p360.docs.print')}
          </button>
        </div>
      )}
      {canManageDocument(ability, doc) && (
        <div className="row" style={{ marginTop: 10 }}>
          <button disabled={docBusy} onClick={onApprove}>
            <Icon name="check" size={15} />
            {t('p360.docs.approve')}
          </button>
          <button className="secondary" disabled={docBusy} onClick={onEdit}>
            <Icon name="edit" size={15} />
            {t('p360.docs.edit')}
          </button>
          <button className="danger" disabled={docBusy} onClick={onReject}>
            <Icon name="x" size={15} />
            {t('p360.docs.reject')}
          </button>
        </div>
      )}
    </div>
  )
}
