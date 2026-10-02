import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { integrationApi } from '../integrationApi'
import type { Report } from '../integrationApi'
import './integrations.css'
import ClinicalSummaryPanel from './ClinicalSummaryPanel'

export default function PatientSharedReports() {
  const { id } = useParams()
  const [reports, setReports] = useState<Report[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const load = async () => {
    setBusy(true)
    setReports(null)
    setError('')
    try {
      setReports(await integrationApi.shared(Number(id)))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Abruf fehlgeschlagen')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="integration-studio">
      <Link to={`/patients/${id}`}>Zurück zur Patientenakte</Link>
      <section className="card">
        <h1>Vom Patienten freigegebene Unterlagen</h1>
        <p>
          Der Abruf setzt eine aktuelle, persönliche Freigabe im Patientenportal voraus. Diese Unterlagen sind
          ungeprüfte Originalangaben und werden nicht automatisch zur freigegebenen Praxisdokumentation.
        </p>
        <button disabled={busy} onClick={() => void load()}>
          Freigabe prüfen und Unterlagen abrufen
        </button>
        {error && <p role="alert">{error}</p>}
        {reports?.length === 0 && <p>Keine Unterlagen vorhanden.</p>}
        {reports?.map((report) => (
          <article className="integration-operation" key={report.id}>
            <h2>{report.title}</h2>
            <p>
              {report.source} · {new Date(report.createdAt).toLocaleString()}
            </p>
            <pre>{report.content}</pre>
            <ClinicalSummaryPanel patient={Number(id)} report={report.id} />
          </article>
        ))}
      </section>
    </div>
  )
}
