import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import type { PatientSummary } from '../types'

/** Serverseitige Patienten-Schnellsuche (max. 6 Treffer, entprellt via Sequenz). */
export function GlobalSearch() {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const [hits, setHits] = useState<PatientSummary[]>([])
  const [searching, setSearching] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const seqRef = useRef(0)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [open])

  // Sequenznummer verwirft ueberholte Antworten bei schneller Eingabe.
  useEffect(() => {
    const needle = query.trim()
    if (needle.length < 2) {
      setHits([])
      setSearching(false)
      return
    }
    const seq = ++seqRef.current
    setSearching(true)
    api
      .patientsPage(0, 6, needle)
      .then((r) => {
        if (seqRef.current === seq) {
          setHits(r.content)
          setSearching(false)
        }
      })
      .catch(() => {
        if (seqRef.current === seq) {
          setHits([])
          setSearching(false)
        }
      })
  }, [query])

  const needle = query.trim()

  return (
    <div className="topbar-search" ref={boxRef}>
      <label htmlFor="global-search" className="sr-only">
        Schnellsuche
      </label>
      <input
        id="global-search"
        placeholder="Schnellsuche …"
        value={query}
        autoComplete="off"
        onFocus={() => {
          setOpen(true)
        }}
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false)
        }}
      />
      {open && needle.length >= 2 && (
        <div className="search-results" role="listbox" aria-label="Suchergebnisse">
          {searching && <span className="search-foot">Suche …</span>}
          {!searching && hits.length === 0 && <span className="search-foot">Keine Treffer</span>}
          {hits.map((p) => (
            <Link
              key={p.id}
              to={`/patients/${p.id}`}
              onClick={() => {
                setOpen(false)
                setQuery('')
              }}
            >
              {p.firstName} {p.lastName}
            </Link>
          ))}
          <Link
            className="search-foot"
            to="/patients"
            onClick={() => {
              setOpen(false)
              setQuery('')
            }}
          >
            Alle Patienten →
          </Link>
        </div>
      )}
    </div>
  )
}
