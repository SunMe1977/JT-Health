import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from './api'
import { useToast, ErrorPanel, Icon } from './ui'
import type { Document } from './types'

const DEMO_NOTES =
  'Demo-Fall: Patient klagt über Schmerzen im unteren Rücken beim Heben. Heute Mobilisation der LWS und Kräftigung der Rumpfmuskulatur durchgeführt. Verträgt Übungen gut.'

const STEPS = ['Patient anlegen', 'Entwurf erstellen', 'Entwurf freigeben', 'Audit-Eintrag ansehen']

export default function DemoPlayer() {
  const { notify } = useToast()
  const [running, setRunning] = useState(false)
  const [step, setStep] = useState(-1)
  const [patientId, setPatientId] = useState<number | null>(null)
  const [patientName, setPatientName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const run = async () => {
    if (running) return
    setRunning(true)
    setError(null)
    setPatientId(null)
    try {
      setStep(0)
      const stamp = new Date().toLocaleTimeString('de-DE', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
      const patient = await api.createPatient('Demo', `Fall ${stamp}`)
      setPatientName(`${patient.firstName} ${patient.lastName}`)
      setStep(1)
      const doc: Document = await api.generateDocument(patient.id, DEMO_NOTES)
      setStep(2)
      await api.approveDocument(patient.id, doc.id, doc.content ?? doc.aiDraft)
      setPatientId(patient.id)
      setStep(3)
      notify('Demo-Fall abgeschlossen', 'success')
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Demo-Fall fehlgeschlagen')
      notify('Demo-Fall fehlgeschlagen', 'error')
    } finally {
      setRunning(false)
    }
  }

  return (
    <div className="card" style={{ borderLeft: '4px solid var(--primary)', marginBottom: 16 }}>
      <div className="patient-row">
        <b>
          <Icon name="play" />
          Demo-Modus: Fall einmal durchspielen
        </b>
        <button onClick={run} disabled={running}>
          <Icon name="play" size={14} />
          {running ? 'Läuft …' : 'Demo-Fall abspielen'}
        </button>
      </div>
      <p className="muted" style={{ marginBottom: 8 }}>
        Legt einen Demo-Patienten an, erstellt einen Entwurf, gibt ihn frei und verlinkt den
        Nachweis – der komplette Ablauf in unter einer Minute.
      </p>
      {step >= 0 && (
        <ol style={{ margin: '8px 0', paddingLeft: 20, fontSize: 14 }}>
          {STEPS.map((label, i) => (
            <li key={label} style={{ fontWeight: i === step && running ? 700 : 400 }}>
              {i < step || (!running && patientId !== null) ? '✓ ' : i === step && running ? '▶ ' : '○ '}
              {label}
            </li>
          ))}
        </ol>
      )}
      {error && <ErrorPanel message={error} onRetry={run} retryLabel="Nochmal abspielen" />}
      {!running && patientId !== null && (
        <div className="row" style={{ marginTop: 8 }}>
          <span className="badge approved">Demo-Fall abgeschlossen</span>
          <Link className="link-btn" to={`/patients/${patientId}`}>
            Zum Demo-Patienten ({patientName}) →
          </Link>
          <Link className="link-btn" to="/audit">
            Im Audit ansehen →
          </Link>
        </div>
      )}
    </div>
  )
}
