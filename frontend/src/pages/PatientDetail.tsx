import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { canManageDocument, defineAbilitiesFor } from '../abilities'
import { hasPermission } from '../rolePermissions'
import { api } from '../api'
import { useAuth } from '../auth'
import { Avatar, DocCompare, Icon, MarkerChecklist, Modal, Skeleton, ConfirmDialog } from '../ui'
import { documentStatusLabel, formatDateTime, formatDate, normalizeLineBreaks, todayLocal } from '../format'
import { aiProvenanceSuffix } from '../components/AiProvenance'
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
          <span className="badge draft">Draft</span>
          <span className="badge pending">Under Review</span>
        </>
      )}
      {doc.status === 'APPROVED' && <span className="badge approved">Approved</span>}
      {doc.status === 'REJECTED' && <span className="badge rejected">Rejected</span>}
      {edited && (
        <span className="badge action" title="Der freigegebene Text weicht vom KI-Entwurf ab">
          Edited
        </span>
      )}
    </span>
  )
}

type PatientTab = 'overview' | 'docs' | 'appointments' | 'comm' | 'history' | 'permissions'

const TAB_DEFS: {
  id: PatientTab
  label: string
  icon: 'home' | 'doc' | 'calendar' | 'chat' | 'audit' | 'shield'
}[] = [
  { id: 'overview', label: 'Übersicht', icon: 'home' },
  { id: 'docs', label: 'Dokumentation', icon: 'doc' },
  { id: 'appointments', label: 'Termine', icon: 'calendar' },
  { id: 'comm', label: 'Kommunikation', icon: 'chat' },
  { id: 'history', label: 'Verlauf', icon: 'audit' },
  { id: 'permissions', label: 'Berechtigungen', icon: 'shield' },
]

export default function PatientDetail() {
  const { id } = useParams()
  const patientId = Number(id)
  const { user } = useAuth()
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
  const [notesInput, setNotesInput] = useState('')
  const [newNote, setNewNote] = useState('')
  const [appointmentAt, setAppointmentAt] = useState(todayLocal())
  const [appointmentReason, setAppointmentReason] = useState('')

  const [generating, setGenerating] = useState(false)
  const [selectedModel, setSelectedModel] = useState('')
  const [promptOptions, setPromptOptions] = useState<PromptOption[]>([])
  const [selectedPromptId, setSelectedPromptId] = useState<number | ''>('')
  const [tab, setTab] = useState<PatientTab>('overview')
  const [activeDoc, setActiveDoc] = useState<Document | null>(null)
  const [editable, setEditable] = useState(false)
  const [docBusy, setDocBusy] = useState(false)
  const [rejectingDoc, setRejectingDoc] = useState<Document | null>(null)
  const [appointmentBusy, setAppointmentBusy] = useState(false)
  const [noteBusy, setNoteBusy] = useState(false)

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
        if (!isAbort(e)) setLoadError(messageOf(e, 'Patient konnte nicht geladen werden'))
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
    setNotesInput('')
    setAppointmentAt(todayLocal())
    setAppointmentReason('')
    setNewNote('')
    setGenerating(false)
    setSelectedModel('')
    setPromptOptions([])
    setSelectedPromptId('')
    setActiveDoc(null)
    setEditable(false)
    setDocBusy(false)
    setRejectingDoc(null)
    setAppointmentBusy(false)
    setNoteBusy(false)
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
    return <Skeleton lines={6} label="Patient wird geladen" />
  }

  const generate = async () => {
    if (!notesInput.trim() || generating) return
    setGenerating(true)
    setActionError(null)
    try {
      const canManageModels = hasPermission(user, 'AI_PROVIDER_MANAGE')
      const model = canManageModels ? selectedModel : undefined
      const promptVersionId = selectedPromptId === '' ? undefined : selectedPromptId
      const doc = await api.generateDocument(patientId, notesInput.trim(), model, promptVersionId)
      setActiveDoc(doc)
      setEditable(false)
      setNotesInput('')
      load(abortRef.current?.signal)
    } catch (e) {
      if (!isAbort(e)) setActionError(messageOf(e, 'Fehler bei der KI-Erstellung'))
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
      if (!isAbort(e)) setActionError(messageOf(e, 'Fehler bei Freigabe'))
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
      if (!isAbort(e)) setActionError(messageOf(e, 'Fehler beim Ablehnen'))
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
      if (!isAbort(e)) setActionError(messageOf(e, 'Fehler beim Anlegen'))
    } finally {
      setAppointmentBusy(false)
    }
  }

  const addNote = async () => {
    if (!newNote.trim() || noteBusy) return
    setNoteBusy(true)
    setActionError(null)
    try {
      await api.addNote(patientId, newNote.trim())
      setNewNote('')
      load(abortRef.current?.signal)
    } catch (e) {
      if (!isAbort(e)) setActionError(messageOf(e, 'Fehler beim Speichern'))
    } finally {
      setNoteBusy(false)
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
      if (!isAbort(e)) setActionError(messageOf(e, 'Fehler beim Erstellen der Patienteninfo'))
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
      if (!isAbort(e)) setActionError(messageOf(e, 'Fehler bei Freigabe der Patienteninfo'))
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
      if (!isAbort(e)) setActionError(messageOf(e, 'Fehler beim Versand'))
    } finally {
      setCommBusy(false)
    }
  }

  const commStatusLabel = (status: Communication['status']) =>
    status === 'DRAFT' ? 'Entwurf' : status === 'APPROVED' ? 'Freigegeben' : 'Versendet'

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
      setActionError(messageOf(e, 'Stammdaten konnten nicht gespeichert werden'))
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
      requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(elementId)?.focus()))
    }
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
      label: 'Termin',
      text: `${a.reason ?? 'Termin'} · von ${a.createdBy ?? '–'}`,
    })),
    ...detail.documents.map((d) => ({
      at: d.createdAt,
      badge:
        d.status === 'APPROVED'
          ? ('approved' as const)
          : d.status === 'REJECTED'
            ? ('rejected' as const)
            : ('pending' as const),
      label: `Dokumentation (${documentStatusLabel(d.status)})`,
      text: `von ${d.createdBy ?? '–'}${d.approvedBy ? ` · freigegeben von ${d.approvedBy}` : ''} · ${aiProvenanceSuffix(d)}`,
    })),
    ...detail.notes.map((n) => ({
      at: n.createdAt,
      badge: 'action' as const,
      label: 'Notiz',
      text: `${n.body} · von ${n.author ?? '–'}`,
    })),
    ...comms.map((c) => ({
      at: c.createdAt,
      badge:
        c.status === 'SENT'
          ? ('approved' as const)
          : c.status === 'APPROVED'
            ? ('pending' as const)
            : ('action' as const),
      label: `Patienteninfo: ${c.subject} (${commStatusLabel(c.status)})`,
      text: c.deliveryMethod,
    })),
  ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())

  return (
    <>
      <Link className="back-link" to="/patients">
        ← Patienten
      </Link>

      {/* 360° hero: identity + live status badges */}
      <div className="card patient-header p360-hero" style={{ marginBottom: 12 }}>
        <span className="p360-eyebrow">Patient 360° · Zentrale Arbeitsfläche</span>
        <div className="p360-hero-top" style={{ marginTop: 6 }}>
          <span className="avatar-row">
            <Avatar name={`${detail.firstName} ${detail.lastName}`} size={48} />
            <div>
              <h2 style={{ margin: 0 }}>
                {detail.firstName} {detail.lastName}
              </h2>
              <p className="muted" style={{ margin: 4, fontSize: 14 }}>
                {detail.organisation}
                {lastActivity ? ` · letzte Aktivität ${formatDateTime(lastActivity)}` : ''}
              </p>
            </div>
          </span>
          <span className="p360-badges" aria-label="Patientenstatus" style={{ marginLeft: 'auto' }}>
            {drafts.length > 0 ? (
              <span className="badge pending">
                {drafts.length} {drafts.length === 1 ? 'Entwurf' : 'Entwürfe'} · Under Review
              </span>
            ) : (
              <span className="badge approved">Dokumentation aktuell</span>
            )}
            {pendingComms.length > 0 && (
              <span className="badge action">{pendingComms.length} Kommunikation offen</span>
            )}
            {nextAppt && (
              <span className="badge action">Nächster Termin {formatDateTime(nextAppt.occursAt)}</span>
            )}
            {rejectedDocs.length > 0 && (
              <span className="badge rejected">{rejectedDocs.length} abgelehnt</span>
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
              {drafts.length} {drafts.length === 1 ? 'KI-Entwurf wartet' : 'KI-Entwürfe warten'} auf fachliche
              Prüfung
            </b>
            <div className="muted">
              Menschliche Freigabe erforderlich — kein Entwurf darf ohne Prüfung verwendet werden. Neuester
              Entwurf:{' '}
              {formatDateTime(
                drafts
                  .map((d) => d.createdAt)
                  .sort()
                  .slice(-1)[0],
              )}
            </div>
          </div>
          <button onClick={() => goTo('docs')}>
            <Icon name="doc" size={15} />
            Jetzt prüfen
          </button>
        </div>
      ) : pendingComms.length > 0 ? (
        <div className="p360-attention p360-attention-info" role="status">
          <Icon name="chat" size={22} />
          <div style={{ flex: 1, minWidth: 220 }}>
            <b>{pendingComms.length} Patienteninformation wartet auf Freigabe</b>
            <div className="muted">Dokumentation ist aktuell — Kommunikation ist der nächste Schritt.</div>
          </div>
          <button onClick={() => goTo('comm')}>Ansehen</button>
        </div>
      ) : (
        <div className="p360-attention p360-attention-ok" role="status">
          <Icon name="check" size={22} />
          <div style={{ flex: 1, minWidth: 220 }}>
            <b>Alles freigegeben — keine offenen Prüfungen</b>
            <div className="muted">
              {approvedDocs.length} freigegebene Dokumentationen · {detail.notes.length} Notizen ·{' '}
              {detail.appointments.length} Termine
            </div>
          </div>
        </div>
      )}

      {/* Contextual actions: common tasks without leaving the workspace */}
      <div className="p360-quickactions" aria-label="Schnellaktionen">
        {canGenerate && (
          <button className="secondary" onClick={() => goTo('docs', 'notes-input')}>
            <Icon name="sparkles" size={14} />
            KI-Entwurf erstellen
          </button>
        )}
        {drafts.length > 0 && canApproveDocs && (
          <button className="secondary" onClick={() => goTo('docs')}>
            <Icon name="approval" size={14} />
            Prüfung öffnen ({drafts.length})
          </button>
        )}
        {canWriteNotes && (
          <button className="secondary" onClick={() => goTo('overview', 'new-note')}>
            <Icon name="plus" size={14} />
            Notiz anlegen
          </button>
        )}
        {canCreateAppointment && (
          <button className="secondary" onClick={() => goTo('appointments', 'appointment-at')}>
            <Icon name="calendar" size={14} />
            Neuer Termin
          </button>
        )}
        <button className="secondary" onClick={() => goTo('history')}>
          <Icon name="audit" size={14} />
          Verlauf ansehen
        </button>
      </div>

      {actionError && (
        <div className="error" role="alert">
          {actionError}
          <button className="secondary" style={{ marginLeft: 12 }} onClick={() => setActionError(null)}>
            Schließen
          </button>
        </div>
      )}

      <div className="tabs" role="tablist" aria-label="Patientenbereiche">
        {TAB_DEFS.map((t) => (
          <button
            key={t.id}
            role="tab"
            id={`patient-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls="patient-panel"
            tabIndex={tab === t.id ? 0 : -1}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight') moveTab(t.id, 1)
              if (e.key === 'ArrowLeft') moveTab(t.id, -1)
            }}
            className={tab === t.id ? 'active' : ''}
            onClick={() => setTab(t.id)}
          >
            <Icon name={t.icon} size={14} />
            {t.label}
            {t.id === 'docs' && drafts.length > 0 && (
              <span className="badge pending" style={{ marginLeft: 6 }}>
                {drafts.length}
              </span>
            )}
            {t.id === 'comm' && pendingComms.length > 0 && (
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
            <div className="p360-status-grid" aria-label="Aktueller Status">
              <div className="p360-status-cell">
                <div className="p360-num">{drafts.length}</div>
                <div className="p360-cap">Entwürfe zur Prüfung</div>
              </div>
              <div className="p360-status-cell">
                <div className="p360-num">{approvedDocs.length}</div>
                <div className="p360-cap">Freigegebene Dokumente</div>
              </div>
              <div className="p360-status-cell">
                <div className="p360-num">{detail.notes.length}</div>
                <div className="p360-cap">Notizen</div>
              </div>
              <div className="p360-status-cell">
                <div className="p360-num">{upcomingAppointments.length}</div>
                <div className="p360-cap">Anstehende Termine</div>
              </div>
              <div className="p360-status-cell">
                <div className="p360-num">{comms.length}</div>
                <div className="p360-cap">Kommunikationen</div>
              </div>
            </div>

            <div className="card">
              <div className="patient-row">
                <b>
                  <Icon name="users" size={15} />
                  Stammdaten
                </b>
                {canEditContact && !editingContact && (
                  <button className="secondary" onClick={startContactEdit}>
                    <Icon name="edit" size={14} />
                    Bearbeiten
                  </button>
                )}
              </div>
              {!editingContact ? (
                <dl className="meta-grid" style={{ marginTop: 10 }}>
                  <div>
                    <dt>Adresse</dt>
                    <dd>
                      {[detail.street, [detail.zipCode, detail.city].filter(Boolean).join(' ')]
                        .filter((v) => v != null && v !== '')
                        .join(', ') || '–'}
                      {detail.country ? ` · ${detail.country}` : ''}
                    </dd>
                  </div>
                  <div>
                    <dt>Telefon</dt>
                    <dd>{detail.phone ?? '–'}</dd>
                  </div>
                  <div>
                    <dt>E-Mail</dt>
                    <dd>{detail.email ?? '–'}</dd>
                  </div>
                  <div>
                    <dt>Geburtsdatum</dt>
                    <dd>{detail.birthDate ? formatDate(detail.birthDate) : '–'}</dd>
                  </div>
                  <div>
                    <dt>Notfallkontakt</dt>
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
                        <label htmlFor="contact-street">Straße und Hausnummer</label>
                        <input
                          id="contact-street"
                          value={contactDraft.street ?? ''}
                          onChange={(e) => setContactField('street', e.target.value)}
                        />
                      </div>
                      <div>
                        <label htmlFor="contact-zip">PLZ</label>
                        <input
                          id="contact-zip"
                          value={contactDraft.zipCode ?? ''}
                          onChange={(e) => setContactField('zipCode', e.target.value)}
                        />
                      </div>
                      <div>
                        <label htmlFor="contact-city">Ort</label>
                        <input
                          id="contact-city"
                          value={contactDraft.city ?? ''}
                          onChange={(e) => setContactField('city', e.target.value)}
                        />
                      </div>
                      <div>
                        <label htmlFor="contact-country">Land</label>
                        <input
                          id="contact-country"
                          value={contactDraft.country ?? ''}
                          onChange={(e) => setContactField('country', e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="row" style={{ marginTop: 8 }}>
                      <div>
                        <label htmlFor="contact-phone">Telefon</label>
                        <input
                          id="contact-phone"
                          value={contactDraft.phone ?? ''}
                          onChange={(e) => setContactField('phone', e.target.value)}
                        />
                      </div>
                      <div>
                        <label htmlFor="contact-email">E-Mail</label>
                        <input
                          id="contact-email"
                          type="email"
                          value={contactDraft.email ?? ''}
                          onChange={(e) => setContactField('email', e.target.value)}
                        />
                      </div>
                      <div>
                        <label htmlFor="contact-birthdate">Geburtsdatum</label>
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
                        <label htmlFor="contact-emergency-name">Notfallkontakt (Name)</label>
                        <input
                          id="contact-emergency-name"
                          value={contactDraft.emergencyContactName ?? ''}
                          onChange={(e) => setContactField('emergencyContactName', e.target.value)}
                        />
                      </div>
                      <div>
                        <label htmlFor="contact-emergency-phone">Notfallkontakt (Telefon)</label>
                        <input
                          id="contact-emergency-phone"
                          value={contactDraft.emergencyContactPhone ?? ''}
                          onChange={(e) => setContactField('emergencyContactPhone', e.target.value)}
                        />
                      </div>
                    </div>
                    <div className="row" style={{ marginTop: 12 }}>
                      <button disabled={contactBusy} onClick={() => void saveContact()}>
                        {contactBusy ? 'Speichert …' : 'Speichern'}
                      </button>
                      <button
                        className="secondary"
                        disabled={contactBusy}
                        onClick={() => {
                          setEditingContact(false)
                          setContactDraft(null)
                        }}
                      >
                        Abbrechen
                      </button>
                    </div>
                  </>
                )
              )}
            </div>

            {(detail.emergencyContactName || drafts.length > 0 || pendingComms.length > 0) && (
              <div className="p360-important" role="note" aria-label="Wichtige Informationen">
                <b>Wichtig</b>
                <ul className="p360-cap-list" style={{ marginTop: 4 }}>
                  {detail.emergencyContactName && (
                    <li>
                      Notfallkontakt: {detail.emergencyContactName}
                      {detail.emergencyContactPhone ? ` (${detail.emergencyContactPhone})` : ''}
                    </li>
                  )}
                  {drafts.length > 0 && (
                    <li>
                      {drafts.length} {drafts.length === 1 ? 'Entwurf wartet' : 'Entwürfe warten'} auf
                      fachliche Prüfung —{' '}
                      <button
                        className="secondary"
                        style={{ minHeight: 28, padding: '2px 10px', fontSize: 12 }}
                        onClick={() => goTo('docs')}
                      >
                        Prüfen
                      </button>
                    </li>
                  )}
                  {pendingComms.length > 0 && (
                    <li>{pendingComms.length} Patienteninformationen warten auf Freigabe.</li>
                  )}
                </ul>
              </div>
            )}

            <h3 className="section-title">
              <Icon name="audit" size={15} />
              Letzte Aktivität
            </h3>
            <div className="card">
              {recentEvents.length === 0 && <p className="muted">Noch keine Aktivität vorhanden.</p>}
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
                  Vollständigen Verlauf ansehen ({recentEvents.length})
                </button>
              )}
            </div>

            <h3 className="section-title">
              <Icon name="edit" size={15} />
              Notizen
            </h3>
            <div className="card">
              {detail.notes.length === 0 && <p className="muted">Keine Notizen vorhanden.</p>}
              {detail.notes.map((n) => (
                <div key={n.id} style={{ borderBottom: '1px solid var(--border)', padding: '10px 0' }}>
                  <p style={{ margin: 0 }}>{n.body}</p>
                  <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                    {n.author ?? '–'} · {formatDateTime(n.createdAt)}
                  </div>
                </div>
              ))}
              {canWriteNotes && (
                <>
                  <label htmlFor="new-note" className="sr-only">
                    Neue Notiz
                  </label>
                  <textarea
                    id="new-note"
                    style={{ marginTop: 12 }}
                    placeholder="Neue Notiz …"
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                  />
                  <div className="row" style={{ marginTop: 8 }}>
                    <button className="secondary" onClick={addNote} disabled={!newNote.trim() || noteBusy}>
                      <Icon name="plus" size={15} />
                      Notiz speichern
                    </button>
                  </div>
                </>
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
                  KI-Dokumentation
                </b>
                <label htmlFor="notes-input">Behandlungsnotizen (Eingabe)</label>
                <textarea
                  id="notes-input"
                  placeholder="z. B.: Patient klagt über Schmerzen im Knie beim Treppensteigen. Heute Mobilisation und Kräftigung durchgeführt …"
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                />
                {promptOptions.length > 0 && (
                  <>
                    <label htmlFor="prompt-select" style={{ marginTop: 10 }}>
                      Master-Prompt (Vorlage für diesen Fall)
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
                          {o.active ? ' (Standard)' : ''}
                        </option>
                      ))}
                    </select>
                  </>
                )}
                <div className="row" style={{ marginTop: 10 }}>
                  <button onClick={generate} disabled={generating || !notesInput.trim()}>
                    <Icon name="sparkles" size={15} />
                    {generating ? 'Entwurf wird erstellt …' : 'Dokumentationsentwurf erstellen'}
                  </button>
                </div>
                <div className="hint-bar">
                  KI erstellt nur Entwürfe – fachliche Prüfung erforderlich. Die Freigabe bleibt bei
                  Therapeut/Admin (Human-in-the-loop).
                </div>
                <ol className="process-steps" aria-label="Ablauf der KI-Dokumentation">
                  <li>1 · Eingabe</li>
                  <li>2 · KI-Entwurf</li>
                  <li className="human">3 · Fachprüfung – Verantwortung bleibt beim Menschen</li>
                  <li>4 · Freigabe</li>
                </ol>
              </div>
            )}

            {activeDoc && canGenerate && (
              <div className="card" style={{ marginTop: 16, borderColor: 'var(--primary)' }}>
                <div className="patient-row">
                  <b>Strukturierter Entwurf</b>
                  <span className="badge action">KI-generiert</span>
                </div>
                <MarkerChecklist text={activeDoc.content ?? activeDoc.aiDraft} />
                <div className="muted" style={{ fontSize: 12, marginTop: 8 }}>
                  Erstellt: {formatDateTime(activeDoc.createdAt)} · von {activeDoc.createdBy ?? '–'} ·{' '}
                  {aiProvenanceSuffix(activeDoc)}
                </div>
                <textarea
                  aria-label="Entwurfstext"
                  readOnly={!editable}
                  style={{ marginTop: 10, minHeight: 220, background: editable ? '#fff' : '#f8fafc' }}
                  value={activeDoc.content ?? activeDoc.aiDraft}
                  onChange={(e) => setActiveDoc({ ...activeDoc, content: e.target.value })}
                />
                <div className="row" style={{ marginTop: 10 }}>
                  <button
                    disabled={docBusy}
                    onClick={() => approveDoc(activeDoc, activeDoc.content ?? activeDoc.aiDraft)}
                  >
                    <Icon name="check" size={15} />
                    Freigeben
                  </button>
                  <button className="secondary" disabled={docBusy} onClick={() => setEditable(true)}>
                    <Icon name="edit" size={15} />
                    Bearbeiten
                  </button>
                  <button className="danger" disabled={docBusy} onClick={() => setRejectingDoc(activeDoc)}>
                    <Icon name="x" size={15} />
                    Ablehnen
                  </button>
                </div>
              </div>
            )}

            <h3 className="section-title">
              <Icon name="approval" size={15} />
              Zur Prüfung ({drafts.length})
            </h3>
            {drafts.length === 0 && <div className="card muted">Keine Entwürfe zur Prüfung.</div>}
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
              Freigegeben ({approvedDocs.length})
            </h3>
            {approvedDocs.length === 0 && <div className="card muted">Keine freigegebenen Dokumente.</div>}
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
              <p className="muted">+ {approvedDocs.length - 5} weitere freigegebene Dokumente im Verlauf.</p>
            )}

            {rejectedDocs.length > 0 && (
              <>
                <h3 className="section-title">
                  <Icon name="x" size={15} />
                  Abgelehnt ({rejectedDocs.length})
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
              Termine
            </h3>
            {nextAppt && (
              <div className="p360-next-appt" role="status">
                <Icon name="calendar" size={20} />
                <div>
                  <b>Nächster Termin: {formatDateTime(nextAppt.occursAt)}</b>
                  <div className="muted">{nextAppt.reason ?? 'Kein Grund angegeben'}</div>
                </div>
              </div>
            )}
            <div className="card">
              {detail.appointments.length === 0 && <p className="muted">Keine Termine vorhanden.</p>}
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
                  Terminzeitpunkt
                </label>
                <input
                  id="appointment-at"
                  type="datetime-local"
                  value={appointmentAt}
                  onChange={(e) => setAppointmentAt(e.target.value)}
                />
                <label htmlFor="appointment-reason" className="sr-only">
                  Grund / Bemerkung
                </label>
                <input
                  id="appointment-reason"
                  style={{ flex: 1 }}
                  placeholder="Grund / Bemerkung"
                  value={appointmentReason}
                  onChange={(e) => setAppointmentReason(e.target.value)}
                />
                <button className="secondary" onClick={addAppointment} disabled={appointmentBusy}>
                  <Icon name="plus" size={15} />
                  Termin anlegen
                </button>
              </div>
            </div>
          </>
        )}

        {tab === 'comm' && (
          <>
            <h3 className="section-title" style={{ marginTop: 0 }}>
              <Icon name="chat" size={15} />
              Patientenkommunikation
            </h3>
            {(pendingComms.length > 0 || approvedComms.length > 0) && (
              <div className="p360-badges" style={{ marginBottom: 10 }}>
                {pendingComms.length > 0 && (
                  <span className="badge action">{pendingComms.length} Entwurf wartet auf Freigabe</span>
                )}
                {approvedComms.length > 0 && (
                  <span className="badge pending">{approvedComms.length} freigegeben, unversendet</span>
                )}
              </div>
            )}
            <div className="card">
              {canGenerate && detail.documents.some((d) => d.status === 'APPROVED') && (
                <div className="row" style={{ marginBottom: 12 }}>
                  <button onClick={generateComm} disabled={commBusy}>
                    <Icon name="sparkles" size={15} />
                    Patienten-Zusammenfassung erstellen (KI)
                  </button>
                </div>
              )}
              {activeComm && (
                <>
                  <label htmlFor="comm-subject">Betreff</label>
                  <input
                    id="comm-subject"
                    value={commSubject}
                    onChange={(e) => setCommSubject(e.target.value)}
                    readOnly={activeComm.status !== 'DRAFT'}
                  />
                  <label htmlFor="comm-body">Text</label>
                  <textarea
                    id="comm-body"
                    value={commBody}
                    onChange={(e) => setCommBody(e.target.value)}
                    readOnly={activeComm.status !== 'DRAFT'}
                  />
                  {activeComm.status === 'DRAFT' && canApproveCommunication && (
                    <div className="row" style={{ marginTop: 10 }}>
                      <button onClick={() => approveComm()} disabled={commBusy}>
                        <Icon name="check" size={15} />
                        Freigeben
                      </button>
                    </div>
                  )}
                  {activeComm.status === 'APPROVED' && canSendCommunication && (
                    <div className="row" style={{ marginTop: 10 }}>
                      <button onClick={() => sendComm()} disabled={commBusy}>
                        <Icon name="check" size={15} />
                        Versenden (Demo)
                      </button>
                    </div>
                  )}
                </>
              )}
              {comms.length === 0 && <p className="muted">Noch keine Patienteninformationen.</p>}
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
                            Bearbeiten
                          </button>
                          <button disabled={commBusy} onClick={() => approveComm(c)}>
                            <Icon name="check" size={15} />
                            Freigeben
                          </button>
                        </>
                      )}
                      {c.status === 'APPROVED' && canSendCommunication && (
                        <button disabled={commBusy} onClick={() => sendComm(c)}>
                          <Icon name="check" size={15} />
                          Versenden (Demo)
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
              Verlauf
            </h3>
            <div className="p360-badges" style={{ marginBottom: 10 }} aria-label="Legende">
              <span className="badge draft">Draft</span>
              <span className="badge pending">Under Review</span>
              <span className="badge action">Edited</span>
              <span className="badge approved">Approved</span>
              <span className="badge rejected">Rejected</span>
            </div>
            <div className="card">
              {recentEvents.length === 0 && <p className="muted">Noch kein Verlauf vorhanden.</p>}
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
              Ihre Berechtigungen für diesen Patienten
            </h3>
            <div className="card">
              <p className="muted" style={{ marginTop: 0 }}>
                Sie sehen ausschließlich Informationen, für die Ihre Rolle freigegeben ist. Jede Aktion wird
                zusätzlich serverseitig geprüft.
              </p>
              <div
                style={{
                  display: 'grid',
                  gap: 12,
                  gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                }}
              >
                <div>
                  <b>Sie können</b>
                  <ul className="p360-cap-list" style={{ marginTop: 4 }}>
                    <li>Patientendaten und Verlauf einsehen</li>
                    {canWriteNotes && <li>Notizen anlegen</li>}
                    {canCreateAppointment && <li>Termine anlegen</li>}
                    {canEditContact && <li>Stammdaten bearbeiten</li>}
                    {canGenerate && <li>KI-Entwürfe erstellen (nur Entwürfe, keine Entscheidungen)</li>}
                    {canApproveDocs && <li>Eigene Entwürfe freigeben oder ablehnen (ADMIN: alle)</li>}
                    {canApproveCommunication && <li>Patienteninformationen freigeben</li>}
                    {canSendCommunication && <li>Freigegebene Informationen versenden (Demo)</li>}
                  </ul>
                </div>
                <div>
                  <b>Nicht freigegeben</b>
                  <ul className="p360-cap-list" style={{ marginTop: 4 }}>
                    {!canWriteNotes && <li>Notizen anlegen</li>}
                    {!canCreateAppointment && <li>Termine anlegen</li>}
                    {!canEditContact && <li>Stammdaten bearbeiten</li>}
                    {!canGenerate && <li>KI-Entwürfe erstellen</li>}
                    {!canApproveDocs && <li>Entwürfe freigeben oder ablehnen</li>}
                    {!canApproveCommunication && <li>Patienteninformationen freigeben</li>}
                    {!canSendCommunication && <li>Informationen versenden</li>}
                  </ul>
                  {canWriteNotes &&
                    canCreateAppointment &&
                    canEditContact &&
                    canGenerate &&
                    canApproveDocs &&
                    canApproveCommunication &&
                    canSendCommunication && <p className="muted">Alles freigegeben — volle Arbeitsfläche.</p>}
                </div>
              </div>
              <p className="muted" style={{ marginBottom: 0 }}>
                Ausgeblendete Aktionen sind keine Sicherheitsmaßnahme der Anzeige: Das Backend lehnt
                unberechtigte Anfragen mit 403 ab und protokolliert sie im Audit Log.
              </p>
            </div>
          </>
        )}
      </div>
      {rejectingDoc && (
        <ConfirmDialog
          title="Dokumentation ablehnen"
          body={
            <p>
              Der Entwurf für {detail.firstName} {detail.lastName} wird als abgelehnt markiert und bleibt in
              der Historie erhalten. Abgelehnte Entwürfe werden nie klinisch verwendet.
            </p>
          }
          confirmLabel="Ablehnen bestätigen"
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
        <Modal title="Arztbrief" onClose={() => setLetterDoc(null)}>
          <div className="print-letter">
            <div className="letter-head">
              <div>
                <b>{detail.organisation}</b>
                <br />
                Physiotherapie-Praxis
              </div>
              <div style={{ textAlign: 'right' }}>
                {new Date().toLocaleDateString('de-DE', {
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                })}
              </div>
            </div>
            <b>Befundbericht / Arztbrief</b>
            <div className="letter-meta">
              Patient: {detail.firstName} {detail.lastName} (ID {detail.id})
              <br />
              Dokumentation #{letterDoc.id} · {documentStatusLabel(letterDoc.status)}
              {letterDoc.approvedBy ? ` · freigegeben von ${letterDoc.approvedBy}` : ''}
            </div>
            <pre className="draft">{normalizeLineBreaks(letterDoc.content ?? letterDoc.aiDraft) || '–'}</pre>
            <div className="letter-sign">
              <div>Unterschrift Praxis</div>
              <div>Freigegeben von {letterDoc.approvedBy ?? letterDoc.createdBy ?? '–'}</div>
            </div>
          </div>
          <div className="row no-print" style={{ marginTop: 12 }}>
            <button onClick={() => window.print()}>
              <Icon name="print" size={15} />
              Drucken
            </button>
            <button className="secondary" onClick={() => setLetterDoc(null)}>
              Schließen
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
        <b>Dokumentation #{doc.id}</b>
        <span className="p360-badges">
          <span className={`badge ${doc.status.toLowerCase()}`}>{documentStatusLabel(doc.status)}</span>
          <DocBadges doc={doc} />
        </span>
      </div>
      <div className="muted" style={{ fontSize: 12, margin: '6px 0 10px' }}>
        {formatDateTime(doc.createdAt)} · von {doc.createdBy}
        {doc.approvedBy ? ` · freigegeben von ${doc.approvedBy}` : ''} · {aiProvenanceSuffix(doc)}
      </div>
      <DocCompare draft={doc.content ?? doc.aiDraft} source={doc.sourceNotes} />
      <MarkerChecklist text={doc.content ?? doc.aiDraft} />
      {doc.status === 'APPROVED' && (
        <div className="row" style={{ marginTop: 10 }}>
          <button className="secondary" onClick={onPrint}>
            <Icon name="print" size={15} />
            Arztbrief drucken
          </button>
        </div>
      )}
      {canManageDocument(ability, doc) && (
        <div className="row" style={{ marginTop: 10 }}>
          <button disabled={docBusy} onClick={onApprove}>
            <Icon name="check" size={15} />
            Freigeben
          </button>
          <button className="secondary" disabled={docBusy} onClick={onEdit}>
            <Icon name="edit" size={15} />
            Bearbeiten
          </button>
          <button className="danger" disabled={docBusy} onClick={onReject}>
            <Icon name="x" size={15} />
            Ablehnen
          </button>
        </div>
      )}
    </div>
  )
}
