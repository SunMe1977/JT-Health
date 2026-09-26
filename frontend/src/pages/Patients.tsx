import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { hasPermission } from '../rolePermissions'
import { useAuth } from '../auth'
import { EmptyState, ErrorPanel, Skeleton, Avatar, Icon } from '../ui'
import type { PatientContact, PatientSummary } from '../types'

const PAGE_SIZE = 24

const emptyContact = (): PatientContact => ({
  street: null,
  zipCode: null,
  city: null,
  country: null,
  phone: null,
  email: null,
  birthDate: null,
  emergencyContactName: null,
  emergencyContactPhone: null,
})

function hasContact(p: PatientSummary): boolean {
  return !!(p.city || p.phone)
}

export default function Patients() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const canCreate = hasPermission(user, 'PATIENT_CREATE')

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
  const [contact, setContact] = useState<PatientContact>(emptyContact)
  const [creating, setCreating] = useState(false)
  const seqRef = useRef(0)
  const debounceRef = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(debounceRef.current), [])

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

  const setContactField = (field: keyof PatientContact, value: string) => {
    setContact((c) => ({ ...c, [field]: value === '' ? null : value }))
  }

  const create = async () => {
    if (!firstName.trim() || !lastName.trim() || creating) return
    setCreating(true)
    setError(null)
    try {
      const created = await api.createPatient(firstName.trim(), lastName.trim(), contact)
      setShowNew(false)
      setFirstName('')
      setLastName('')
      setContact(emptyContact())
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
            Neuer Patient
          </button>
        )}
      </div>
      {error && <ErrorPanel message={error} onRetry={() => load(page, query)} />}
      <p className="muted" style={{ margin: '0 0 12px' }}>
        Synthetische Demo-Daten — keine echten Patientendaten.
      </p>
      {loading && <Skeleton lines={4} label="Patienten werden geladen" />}
      {!loading && (
        <p className="muted" aria-live="polite">
          {totalElements === 1 ? '1 Patient' : `${totalElements} Patienten`}
          {searching ? ` für „${needle}“` : ' insgesamt'}
        </p>
      )}
      {!loading && rows.length === 0 && (
        <EmptyState
          title={
            totalElements === 0 && !searching ? 'Keine Patienten vorhanden' : 'Keine Treffer für diese Suche'
          }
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
          <div className="form-grid" style={{ marginTop: 12 }}>
            <div className="field">
              <label htmlFor="new-first">
                Vorname <span className="required">*</span>
              </label>
              <input
                id="new-first"
                placeholder="Vorname"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="new-last">
                Nachname <span className="required">*</span>
              </label>
              <input
                id="new-last"
                placeholder="Nachname"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
              />
            </div>
          </div>
          <div className="form-grid" style={{ marginTop: 8 }}>
            <div className="field">
              <label htmlFor="new-street">Straße und Hausnummer</label>
              <input
                id="new-street"
                placeholder="Straße und Hausnummer"
                value={contact.street ?? ''}
                onChange={(e) => setContactField('street', e.target.value)}
              />
            </div>
            <div className="field" style={{ maxWidth: 140 }}>
              <label htmlFor="new-zip">PLZ</label>
              <input
                id="new-zip"
                placeholder="PLZ"
                value={contact.zipCode ?? ''}
                onChange={(e) => setContactField('zipCode', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="new-city">Ort</label>
              <input
                id="new-city"
                placeholder="Ort"
                value={contact.city ?? ''}
                onChange={(e) => setContactField('city', e.target.value)}
              />
            </div>
          </div>
          <div className="form-grid" style={{ marginTop: 8 }}>
            <div className="field">
              <label htmlFor="new-phone">Telefon</label>
              <input
                id="new-phone"
                placeholder="Telefon"
                value={contact.phone ?? ''}
                onChange={(e) => setContactField('phone', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="new-email">E-Mail</label>
              <input
                id="new-email"
                type="email"
                placeholder="E-Mail"
                value={contact.email ?? ''}
                onChange={(e) => setContactField('email', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="new-birthdate">Geburtsdatum</label>
              <input
                id="new-birthdate"
                type="date"
                value={contact.birthDate ?? ''}
                onChange={(e) => setContactField('birthDate', e.target.value)}
              />
            </div>
          </div>
          <div className="form-grid" style={{ marginTop: 8 }}>
            <div className="field">
              <label htmlFor="new-emergency-name">Notfallkontakt (Name)</label>
              <input
                id="new-emergency-name"
                placeholder="Notfallkontakt (Name)"
                value={contact.emergencyContactName ?? ''}
                onChange={(e) => setContactField('emergencyContactName', e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="new-emergency-phone">Notfallkontakt (Telefon)</label>
              <input
                id="new-emergency-phone"
                placeholder="Notfallkontakt (Telefon)"
                value={contact.emergencyContactPhone ?? ''}
                onChange={(e) => setContactField('emergencyContactPhone', e.target.value)}
              />
            </div>
          </div>
          <div className="form-actions" style={{ marginTop: 12 }}>
            <button onClick={create} disabled={creating || !firstName.trim() || !lastName.trim()}>
              <Icon name="plus" size={15} />
              {creating ? 'Wird angelegt …' : 'Anlegen'}
            </button>
          </div>
          <p className="muted" style={{ marginBottom: 0, marginTop: 8 }}>
            Alle Kontaktfelder sind optional und können später ergänzt werden.
          </p>
        </div>
      )}
      <div className="search">
        <label htmlFor="patient-search" className="sr-only">
          Patienten suchen
        </label>
        <div className="search-field">
          <Icon name="search" size={16} />
          <input
            id="patient-search"
            placeholder="Patienten suchen …"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              // Debounce: kein Request pro Tastenschlag (Backend-Last, Race-Guard bleibt).
              window.clearTimeout(debounceRef.current)
              const value = e.target.value
              debounceRef.current = window.setTimeout(() => load(0, value), 250)
            }}
          />
        </div>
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
              {(p.city || p.phone) && (
                <span className="muted" style={{ fontSize: 13 }}>
                  {[p.city, p.phone].filter(Boolean).join(' · ')}
                </span>
              )}
              <span className={`badge ${hasContact(p) ? 'approved' : 'pending'}`}>
                {hasContact(p) ? 'Kontakt vorhanden' : 'Kontakt ergänzen'}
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
