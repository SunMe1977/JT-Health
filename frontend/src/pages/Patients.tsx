import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { EmptyState, ErrorPanel, Skeleton, Avatar, Icon } from '../ui'
import type { PatientSummary } from '../types'

const PAGE_SIZE = 24

export default function Patients() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const canCreate = user != null && (user.role === 'ADMIN' || user.role === 'THERAPIST')

  const [rows, setRows] = useState<PatientSummary[]>([])
  const [query, setQuery] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [page, setPage] = useState(0)
  const [totalElements, setTotalElements] = useState(0)
  const [totalPages, setTotalPages] = useState(0)
  const [showNew, setShowNew] = useState(false)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [creating, setCreating] = useState(false)
  const seqRef = useRef(0)

  const load = useCallback((p: number, q: string) => {
    // Sequenznummer verwirft ueberholte Antworten bei schnellen
    // Filter-/Seitenwechseln (sonst gewinnt die letzte Antwort, nicht die neueste Anfrage).
    const seq = ++seqRef.current
    setLoading(true)
    api
      .patientsPage(p, PAGE_SIZE, q)
      .then((r) => {
        if (seqRef.current !== seq) return
        setRows(r.content)
        setPage(r.page)
        setTotalElements(r.totalElements)
        setTotalPages(r.totalPages)
        setError(null)
      })
      .catch((e: Error) => {
        if (seqRef.current !== seq) return
        setError(e.message)
      })
      .finally(() => {
        if (seqRef.current === seq) setLoading(false)
      })
  }, [])

  useEffect(() => {
    load(0, '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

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

  const needle = query.trim()
  const searching = needle !== ''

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
      {error && <ErrorPanel message={error} onRetry={() => load(page, query)} />}
      {loading && <Skeleton lines={4} label="Patienten werden geladen" />}
      {!loading && (
        <p className="muted" aria-live="polite">
          {totalElements === 1
            ? '1 Patient'
            : `${totalElements} Patienten`}
          {searching ? ` für „${needle}“` : ' insgesamt'}
        </p>
      )}
      {!loading && rows.length === 0 && (
        <EmptyState
          title={totalElements === 0 && !searching ? 'Keine Patienten vorhanden' : 'Keine Treffer für diese Suche'}
          hint={
            totalElements === 0 && !searching && canCreate
              ? 'Lege den ersten Patienten an, um zu starten.'
              : undefined
          }
          actionLabel={totalElements === 0 && !searching && canCreate ? '+ Neuer Patient' : undefined}
          onAction={totalElements === 0 && !searching && canCreate ? () => setShowNew(true) : undefined}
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
          onChange={(e) => {
            setQuery(e.target.value)
            load(0, e.target.value)
          }}
        />
      </div>
      {!loading && rows.length > 0 && (
        <div className="patient-cards">
          {rows.map((p) => (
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
      {!loading && totalPages > 1 && (
        <div className="pager">
          <button className="secondary" disabled={page <= 0} onClick={() => load(page - 1, query)}>
            ← Zurück
          </button>
          <span className="muted">
            Seite {page + 1} von {totalPages} · {totalElements} Patienten
          </span>
          <button
            className="secondary"
            disabled={page + 1 >= totalPages}
            onClick={() => load(page + 1, query)}
          >
            Weiter →
          </button>
        </div>
      )}
    </>
  )
}
