import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { EmptyState, ErrorPanel, Skeleton, Avatar, Icon } from '../ui'
import type { PatientSummary } from '../types'

export default function Patients() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const canCreate = user != null && (user.role === 'ADMIN' || user.role === 'THERAPIST')

  const [patients, setPatients] = useState<PatientSummary[]>([])
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [showNew, setShowNew] = useState(false)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [creating, setCreating] = useState(false)

  const load = () => {
    setLoading(true)
    api
      .patients()
      .then(setPatients)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(load, [])

  const create = async () => {
    if (!firstName.trim() || !lastName.trim() || creating) return
    setCreating(true)
    setError(null)
    try {
      const created = await api.createPatient(firstName.trim(), lastName.trim())
      setShowNew(false)
      setFirstName('')
      setLastName('')
      navigate(`/patients/${created.id}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fehler beim Anlegen')
    } finally {
      setCreating(false)
    }
  }

  const needle = query.trim().toLowerCase()
  const visible = needle
    ? patients.filter((p) => `${p.firstName} ${p.lastName}`.toLowerCase().includes(needle))
    : patients

  return (
    <>
      <div className="page-head">
        <h2>
          <Icon name="users" />
          Patienten
        </h2>
        {canCreate && (
          <button onClick={() => setShowNew((v) => !v)} disabled={creating}>
            <Icon name="plus" size={15} />
            + Neuer Patient
          </button>
        )}
      </div>
      {error && <ErrorPanel message={error} onRetry={load} />}
      {loading && <Skeleton lines={4} label="Patienten werden geladen" />}
      {!loading && (
        <p className="muted" aria-live="polite">
          {visible.length === 1
            ? '1 Patient'
            : `${visible.length} Patienten`}
          {needle ? ` für „${query.trim()}“` : ' insgesamt'}
        </p>
      )}
      {!loading && visible.length === 0 && (
        <EmptyState
          title={patients.length === 0 ? 'Keine Patienten vorhanden' : 'Keine Treffer für diese Suche'}
          hint={
            patients.length === 0 && canCreate
              ? 'Lege den ersten Patienten an, um zu starten.'
              : undefined
          }
          actionLabel={patients.length === 0 && canCreate ? '+ Neuer Patient' : undefined}
          onAction={patients.length === 0 && canCreate ? () => setShowNew(true) : undefined}
          icon="users"
        />
      )}
      {showNew && (
        <div className="card" style={{ marginBottom: 16 }}>
          <b>Neuer Patient</b>
          <div className="row" style={{ marginTop: 8 }}>
            <label htmlFor="new-first" className="sr-only">
              Vorname
            </label>
            <input
              id="new-first"
              placeholder="Vorname"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
            />
            <label htmlFor="new-last" className="sr-only">
              Nachname
            </label>
            <input
              id="new-last"
              placeholder="Nachname"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
            <button onClick={create} disabled={creating || !firstName.trim() || !lastName.trim()}>
              <Icon name="plus" size={15} />
              {creating ? 'Wird angelegt …' : 'Anlegen'}
            </button>
          </div>
        </div>
      )}
      <div className="search">
        <label htmlFor="patient-search" className="sr-only">
          Patienten suchen
        </label>
        <input
          id="patient-search"
          placeholder="🔍 Patienten suchen …"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {!loading && visible.length > 0 && (
        <div className="patient-cards">
          {visible.map((p) => (
            <div className="card patient-card" key={p.id}>
              <span className="avatar-row">
                <Avatar name={`${p.firstName} ${p.lastName}`} />
                <b>
                  {p.firstName} {p.lastName}
                </b>
              </span>
              <span className="muted" style={{ fontSize: 13 }}>
                Patient-ID: {p.id}
              </span>
              <span className="muted" style={{ fontSize: 13 }}>
                Organisation: {p.organisation}
              </span>
              <div className="card-foot">
                <Link className="link-btn" to={`/patients/${p.id}`}>
                  Details →
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
