import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { canManageDocument, defineAbilitiesFor } from '../abilities'
import { hasPermission } from '../rolePermissions'
import { api } from '../api'
import { useAuth } from '../auth'
import { Avatar, DocCompare, Icon, MarkerChecklist, Modal, Skeleton } from '../ui'
import { documentStatusLabel, formatDateTime, formatDate, normalizeLineBreaks, todayLocal } from '../format'
import { aiProvenanceSuffix } from '../components/AiProvenance'
import type { Communication, Document, PatientContact, PatientDetail } from '../types'

function isAbort(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { name?: string }).name === 'AbortError'
}

function messageOf(e: unknown, fallback: string): string {
  return e instanceof Error && e.message ? e.message : fallback
}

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

  const abortRef = useRef<AbortController | null>(null)

  const [detail, setDetail] = useState<PatientDetail | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const [notesInput, setNotesInput] = useState('')
  const [appointmentAt, setAppointmentAt] = useState(todayLocal())
  const [appointmentReason, setAppointmentReason] = useState('')
  const [newNote, setNewNote] = useState('')

  const [generating, setGenerating] = useState(false)
  const [selectedModel, setSelectedModel] = useState('')
  const [tab, setTab] = useState<'overview' | 'docs' | 'appointments' | 'comm' | 'history'>('overview')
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
      const doc = await api.generateDocument(patientId, notesInput.trim(), model)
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
  const tabOrder = ['overview', 'docs', 'appointments', 'comm', 'history'] as const
  const moveTab = (current: (typeof tabOrder)[number], direction: number) => {
    const next = (tabOrder.indexOf(current) + direction + tabOrder.length) % tabOrder.length
    const nextTab = tabOrder[next]
    setTab(nextTab)
    requestAnimationFrame(() => document.getElementById(`patient-tab-${nextTab}`)?.focus())
  }

  return (
    <>
      <Link className="back-link" to="/patients">
        ← Patienten
      </Link>
      <div className="card patient-header" style={{ marginBottom: 16 }}>
        <span className="avatar-row">
          <Avatar name={`${detail.firstName} ${detail.lastName}`} size={48} />
          <div>
            <h2 style={{ margin: 0 }}>
              {detail.firstName} {detail.lastName}
            </h2>
            <p className="muted" style={{ margin: 4, fontSize: 14 }}>
              {detail.organisation}
            </p>
          </div>
        </span>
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
        <button
          role="tab"
          id="patient-tab-overview"
          aria-selected={tab === 'overview'}
          aria-controls="patient-panel"
          tabIndex={tab === 'overview' ? 0 : -1}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') moveTab('overview', 1)
            if (e.key === 'ArrowLeft') moveTab('overview', -1)
          }}
          className={tab === 'overview' ? 'active' : ''}
          onClick={() => setTab('overview')}
        >
          <Icon name="home" size={14} />
          Übersicht
        </button>
        <button
          role="tab"
          id="patient-tab-docs"
          aria-selected={tab === 'docs'}
          aria-controls="patient-panel"
          tabIndex={tab === 'docs' ? 0 : -1}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') moveTab('docs', 1)
            if (e.key === 'ArrowLeft') moveTab('docs', -1)
          }}
          className={tab === 'docs' ? 'active' : ''}
          onClick={() => setTab('docs')}
        >
          <Icon name="doc" size={14} />
          Dokumentation
        </button>
        <button
          role="tab"
          id="patient-tab-appointments"
          aria-selected={tab === 'appointments'}
          aria-controls="patient-panel"
          tabIndex={tab === 'appointments' ? 0 : -1}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') moveTab('appointments', 1)
            if (e.key === 'ArrowLeft') moveTab('appointments', -1)
          }}
          className={tab === 'appointments' ? 'active' : ''}
          onClick={() => setTab('appointments')}
        >
          <Icon name="calendar" size={14} />
          Termine
        </button>
        <button
          role="tab"
          id="patient-tab-comm"
          aria-selected={tab === 'comm'}
          aria-controls="patient-panel"
          tabIndex={tab === 'comm' ? 0 : -1}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') moveTab('comm', 1)
            if (e.key === 'ArrowLeft') moveTab('comm', -1)
          }}
          className={tab === 'comm' ? 'active' : ''}
          onClick={() => setTab('comm')}
        >
          <Icon name="chat" size={14} />
          Kommunikation
        </button>
        <button
          role="tab"
          id="patient-tab-history"
          aria-selected={tab === 'history'}
          aria-controls="patient-panel"
          tabIndex={tab === 'history' ? 0 : -1}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') moveTab('history', 1)
            if (e.key === 'ArrowLeft') moveTab('history', -1)
          }}
          className={tab === 'history' ? 'active' : ''}
          onClick={() => setTab('history')}
        >
          <Icon name="audit" size={14} />
          Verlauf
        </button>
      </div>

      <div id="patient-panel" role="tabpanel" tabIndex={0}>
        {tab === 'overview' && (
          <>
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
              <Icon name="doc" size={15} />
              Dokumentationshistorie
            </h3>
            {detail.documents.length === 0 && (
              <div className="card muted">Noch keine Dokumentation vorhanden.</div>
            )}
            <div className="grid">
              {detail.documents.map((doc) => (
                <div className={`card${doc.status === 'DRAFT' ? ' approval-panel' : ''}`} key={doc.id}>
                  <div className="patient-row">
                    <b>Dokumentation #{doc.id}</b>
                    <span className={`badge ${doc.status.toLowerCase()}`}>
                      {documentStatusLabel(doc.status)}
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
                      <button className="secondary" onClick={() => setLetterDoc(doc)}>
                        <Icon name="print" size={15} />
                        Arztbrief drucken
                      </button>
                    </div>
                  )}
                  {canManageDocument(ability, doc) && (
                    <div className="row" style={{ marginTop: 10 }}>
                      <button disabled={docBusy} onClick={() => approveDoc(doc)}>
                        <Icon name="check" size={15} />
                        Freigeben
                      </button>
                      <button className="secondary" disabled={docBusy} onClick={() => openDocForEdit(doc)}>
                        <Icon name="edit" size={15} />
                        Bearbeiten
                      </button>
                      <button className="danger" disabled={docBusy} onClick={() => rejectDoc(doc)}>
                        <Icon name="x" size={15} />
                        Ablehnen
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'appointments' && (
          <>
            <h3 className="section-title" style={{ marginTop: 0 }}>
              <Icon name="calendar" size={15} />
              Termine
            </h3>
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
            <div className="card">
              <ul className="timeline">
                {[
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
                    text: `von ${d.createdBy ?? '–'}`,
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
                ]
                  .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
                  .map((e, i) => (
                    <li key={i}>
                      <span className="timeline-time">{formatDateTime(e.at)}</span>
                      <div className="timeline-body">
                        <span className={`badge ${e.badge}`}>{e.label}</span>
                        <span className="timeline-meta">{e.text}</span>
                      </div>
                    </li>
                  ))}
              </ul>
            </div>
          </>
        )}
      </div>
      {rejectingDoc && (
        <Modal title="Dokumentation ablehnen" onClose={() => !docBusy && setRejectingDoc(null)}>
          <p>
            Der Entwurf für {detail.firstName} {detail.lastName} wird als abgelehnt markiert und bleibt in der
            Historie erhalten.
          </p>
          <div className="row" style={{ marginTop: 12 }}>
            <button
              className="danger"
              disabled={docBusy}
              onClick={() => {
                void rejectDoc(rejectingDoc)
                setRejectingDoc(null)
              }}
            >
              Ablehnen bestätigen
            </button>
            <button className="secondary" disabled={docBusy} onClick={() => setRejectingDoc(null)}>
              Abbrechen
            </button>
          </div>
        </Modal>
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
