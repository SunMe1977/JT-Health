import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from './api'
import { useAuth } from './auth'
import { hasPermission } from './rolePermissions'
import { useToast, ErrorPanel, Icon } from './ui'
import type { Document } from './types'

const DEMO_NOTES =
  'Demo-Fall: Patient klagt über Schmerzen im unteren Rücken beim Heben. Heute Mobilisation der LWS und Kräftigung der Rumpfmuskulatur durchgeführt. Verträgt Übungen gut.'

const STEPS = ['Patient anlegen', 'Entwurf erstellen', 'Entwurf freigeben', 'Audit-Eintrag ansehen']

export default function DemoPlayer() {
  const { notify } = useToast()
  const { user } = useAuth()
  const canReadAudit = hasPermission(user, 'AUDIT_READ')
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
    <section className="demo-stage" aria-labelledby="demo-stage-title">
      <div className="demo-stage-head">
        <div>
          <span className="eyebrow">
            <Icon name="sparkles" size={13} /> Geführte Produktdemo
          </span>
          <h2 id="demo-stage-title">Vom Gespräch zum sicheren Nachweis.</h2>
          <p>Ein echter Praxisablauf, in weniger als einer Minute.</p>
        </div>
        <button className="demo-run" onClick={run} disabled={running}>
          <Icon name="play" size={14} />
          {running ? 'Demo läuft …' : 'Demo-Fall abspielen'}
        </button>
      </div>
      {step >= 0 && (
        <ol className="demo-steps">
          {STEPS.map((label, i) => (
            <li
              key={label}
              className={
                i < step || (!running && patientId !== null) ? 'done' : i === step && running ? 'active' : ''
              }
            >
              <span className="demo-step-marker">
                {i < step || (!running && patientId !== null) ? '✓' : i + 1}
              </span>
              <span>{label}</span>
            </li>
          ))}
        </ol>
      )}
      {step < 0 && (
        <div className="demo-teaser">
          <span>
            <Icon name="shield" size={16} /> Erstellt einen nachvollziehbaren Demo-Fall mit Audit-Spur.
          </span>
          <span>4 Schritte · 1 Klick</span>
        </div>
      )}
      {error && <ErrorPanel message={error} onRetry={run} retryLabel="Nochmal abspielen" />}
      {!running && patientId !== null && (
        <div className="demo-complete">
          <div>
            <span className="success-mark">✓</span>
            <div>
              <strong>Fall sicher abgeschlossen</strong>
              <span>Patient, Entwurf und Audit-Nachweis sind bereit.</span>
            </div>
          </div>
          <div className="row">
            <Link className="link-btn" to={`/patients/${patientId}`}>
              Zum Demo-Patienten ({patientName}) →
            </Link>
            {canReadAudit ? (
              <Link className="link-btn" to="/audit">
                Im Audit ansehen →
              </Link>
            ) : (
              <Link className="link-btn" to="/activity">
                Aktivitäten ansehen →
              </Link>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
