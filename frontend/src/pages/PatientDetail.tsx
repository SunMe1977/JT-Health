import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { canManageDocument, defineAbilitiesFor } from '../abilities'
import { api } from '../api'
import { useAuth } from '../auth'
import { documentStatusLabel, formatDateTime, formatDate, todayLocal } from '../format'
import type { Communication, Document, PatientDetail } from '../types'

export default function PatientDetail() {
  const { id } = useParams()
  const patientId = Number(id)
  const { user } = useAuth()
  const ability = defineAbilitiesFor(user)
  const canGenerate = ability.can('generate', 'Document')
  const canWriteNotes = ability.can('create', 'Note')

  const [detail, setDetail] = useState<PatientDetail | null>(null)
  const [error, setError] = useState<string | null>(null)

  const [notesInput, setNotesInput] = useState('')
  const [appointmentAt, setAppointmentAt] = useState(todayLocal())
  const [appointmentReason, setAppointmentReason] = useState('')
  const [newNote, setNewNote] = useState('')

  const [generating, setGenerating] = useState(false)
  const [activeDoc, setActiveDoc] = useState<Document | null>(null)
  const [editable, setEditable] = useState(false)
  const [busy, setBusy] = useState(false)
  const [comms, setComms] = useState<Communication[]>([])
  const [activeComm, setActiveComm] = useState<Communication | null>(null)
  const [commSubject, setCommSubject] = useState('')
  const [commBody, setCommBody] = useState('')

  const load = () => {
    api.patient(patientId).then(setDetail).catch((e: Error) => setError(e.message))
    api.communications(patientId).then(setComms).catch(() => undefined)
  }

  useEffect(load, [patientId])

  const generateComm = async () => {
    const approved = detail?.documents.find((d) => d.status === 'APPROVED')
    if (!approved) return
    try {
      const comm = await api.generateCommunication(patientId, approved.id)
      setActiveComm(comm)
      setCommSubject(comm.subject)
      setCommBody(comm.body)
      load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler beim Erstellen der Patienteninfo')
    }
  }

  const approveComm = async () => {
    if (!activeComm) return
    try {
      const comm = await api.approveCommunication(patientId, activeComm.id, commSubject, commBody)
      setActiveComm(comm)
      load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler bei Freigabe der Patienteninfo')
    }
  }

  const sendComm = async () => {
    if (!activeComm) return
    try {
      await api.sendCommunication(patientId, activeComm.id)
      setActiveComm(null)
      load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler beim Versand')
    }
  }

  if (error) return <div className="error">{error}</div>
  if (!detail) return <p className="muted">Lade Patient …</p>

  const generate = async () => {
    if (!notesInput.trim()) return
    setGenerating(true)
    setError(null)
    try {
      const doc = await api.generateDocument(patientId, notesInput.trim())
      setActiveDoc(doc)
      setEditable(false)
      setNotesInput('')
      load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler bei der KI-Erstellung')
    } finally {
      setGenerating(false)
    }
  }

  const approveDoc = async (doc: Document, content?: string) => {
    setBusy(true)
    setError(null)
    try {
      await api.approveDocument(patientId, doc.id, content ?? doc.content ?? doc.aiDraft)
      setActiveDoc(null)
      load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler bei Freigabe')
    } finally {
      setBusy(false)
    }
  }

  const rejectDoc = async (doc: Document) => {
    setBusy(true)
    setError(null)
    try {
      await api.rejectDocument(patientId, doc.id)
      setActiveDoc(null)
      load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler beim Ablehnen')
    } finally {
      setBusy(false)
    }
  }

  const addAppointment = async () => {
    if (!appointmentAt) return
    try {
      await api.addAppointment(patientId, appointmentAt, appointmentReason)
      setAppointmentReason('')
      setAppointmentAt(todayLocal())
      load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler beim Anlegen')
    }
  }

  const addNote = async () => {
    if (!newNote.trim()) return
    try {
      await api.addNote(patientId, newNote.trim())
      setNewNote('')
      load()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler beim Speichern')
    }
  }

  const openDocForEdit = (doc: Document) => {
    setActiveDoc(doc)
    setEditable(false)
  }

  return (
    <>
      <h2>
        {detail.firstName} {detail.lastName}
      </h2>
      <div className="card">
        <b>Stammdaten</b>
        <p className="muted" style={{ marginBottom: 0 }}>
          Organisation: {detail.organisation} · Patient-ID: {detail.id}
        </p>
      </div>

      {canGenerate && (
        <>
          <h3 className="section-title">AI-Dokumentation</h3>
          <div className="card">
            <label>Behandlungsnotizen (Eingabe)</label>
            <textarea
              placeholder="z. B.: Patient klagt über Schmerzen im Knie beim Treppensteigen. Heute Mobilisation und Kräftigung durchgeführt …"
              value={notesInput}
              onChange={(e) => setNotesInput(e.target.value)}
            />
            <div className="row" style={{ marginTop: 10 }}>
              <button onClick={generate} disabled={generating || !notesInput.trim()}>
                {generating ? 'Entwurf wird erstellt …' : 'Dokumentationsentwurf erstellen'}
              </button>
            </div>
          </div>
        </>
      )}

      {activeDoc && canGenerate && (
        <div className="card" style={{ marginTop: 16, borderColor: 'var(--primary)' }}>
          <b>Strukturierter Entwurf</b>{' '}
          <span className="muted">
            ({activeDoc.aiProvider} / {activeDoc.aiModel} · {activeDoc.promptVersion})
          </span>
          <textarea
            readOnly={!editable}
            style={{ marginTop: 10, minHeight: 220, background: editable ? '#fff' : '#f8fafc' }}
            value={activeDoc.content ?? activeDoc.aiDraft}
            onChange={(e) => setActiveDoc({ ...activeDoc, content: e.target.value })}
          />
          <div className="row" style={{ marginTop: 10 }}>
            <button disabled={busy} onClick={() => approveDoc(activeDoc, activeDoc.content ?? activeDoc.aiDraft)}>
              Freigeben
            </button>
            <button className="secondary" disabled={busy} onClick={() => setEditable(true)}>
              Bearbeiten
            </button>
            <button className="danger" disabled={busy} onClick={() => rejectDoc(activeDoc)}>
              Ablehnen
            </button>
          </div>
        </div>
      )}

      <h3 className="section-title">Termine</h3>
      <div className="card">
        {detail.appointments.length === 0 && <p className="muted">Keine Termine vorhanden.</p>}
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
        <div className="row" style={{ marginTop: 12 }}>
          <input type="datetime-local" value={appointmentAt} onChange={(e) => setAppointmentAt(e.target.value)} />
          <input
            style={{ flex: 1 }}
            placeholder="Grund / Bemerkung"
            value={appointmentReason}
            onChange={(e) => setAppointmentReason(e.target.value)}
          />
          <button className="secondary" onClick={addAppointment}>
            Termin anlegen
          </button>
        </div>
      </div>

      <h3 className="section-title">Notizen</h3>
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
            <textarea
              style={{ marginTop: 12 }}
              placeholder="Neue Notiz …"
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
            />
            <div className="row" style={{ marginTop: 8 }}>
              <button className="secondary" onClick={addNote} disabled={!newNote.trim()}>
                Notiz speichern
              </button>
            </div>
          </>
        )}
      </div>

      <h3 className="section-title">Dokumentationshistorie</h3>
      {detail.documents.length === 0 && (
        <div className="card muted">Noch keine Dokumentation vorhanden.</div>
      )}
      <div className="grid">
        {detail.documents.map((doc) => (
          <div className="card" key={doc.id}>
            <div className="patient-row">
              <b>Dokumentation #{doc.id}</b>
              <span className={`badge ${doc.status.toLowerCase()}`}>{documentStatusLabel(doc.status)}</span>
            </div>
            <div className="muted" style={{ fontSize: 12, margin: '6px 0 10px' }}>
              {doc.aiProvider}/{doc.aiModel} · {doc.promptVersion ?? 'ohne Version'} ·{' '}
              {formatDateTime(doc.createdAt)} · von {doc.createdBy}
              {doc.approvedBy ? ` · freigegeben von ${doc.approvedBy}` : ''}
            </div>
            <pre className="draft">{doc.content ?? doc.aiDraft}</pre>
            {canManageDocument(ability, doc) && (
              <div className="row" style={{ marginTop: 10 }}>
                <button onClick={() => approveDoc(doc)}>Freigeben</button>
                <button className="secondary" onClick={() => openDocForEdit(doc)}>
                  Bearbeiten
                </button>
                <button className="danger" onClick={() => rejectDoc(doc)}>
                  Ablehnen
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      <h3 className="section-title">Patientenkommunikation</h3>
      <div className="card">
        {canGenerate && detail.documents.some((d) => d.status === 'APPROVED') && (
          <div className="row" style={{ marginBottom: 12 }}>
            <button onClick={generateComm}>Patienten-Zusammenfassung erstellen (KI)</button>
          </div>
        )}
        {activeComm && (
          <>
            <label>Betreff</label>
            <input
              value={commSubject}
              onChange={(e) => setCommSubject(e.target.value)}
              readOnly={activeComm.status !== 'DRAFT'}
            />
            <label>Text</label>
            <textarea
              value={commBody}
              onChange={(e) => setCommBody(e.target.value)}
              readOnly={activeComm.status !== 'DRAFT'}
            />
            {activeComm.status === 'DRAFT' && (
              <div className="row" style={{ marginTop: 10 }}>
                <button onClick={approveComm}>Freigeben</button>
              </div>
            )}
            {activeComm.status === 'APPROVED' && (
              <div className="row" style={{ marginTop: 10 }}>
                <button onClick={sendComm}>Versenden (MOCK)</button>
              </div>
            )}
          </>
        )}
        {comms.length === 0 && <p className="muted">Noch keine Patienteninformationen.</p>}
        {comms.map((c) => (
          <div key={c.id} style={{ borderBottom: '1px solid var(--border)', padding: '10px 0' }}>
            <div className="patient-row">
              <b>{c.subject}</b>
              <span className={`badge ${c.status.toLowerCase()}`}>
                {c.status === 'DRAFT' ? 'Entwurf' : c.status === 'APPROVED' ? 'Freigegeben' : 'Versendet'}
              </span>
            </div>
            <p style={{ margin: '6px 0 0' }}>{c.body}</p>
            <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
              {c.deliveryMethod}
              {c.sentAt ? ` · ${formatDateTime(c.sentAt)}` : ''}
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
