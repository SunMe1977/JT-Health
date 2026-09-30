import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, DraftConflictError } from '../api'

/**
 * Bearbeitungsstand eines Dokumententwurfs: serverseitig gespeichert, ohne Freigabe.
 *
 * Zustandsmaschine (als Anzeige und als Sicherheitsregel relevant):
 *
 *   idle ──typing──▶ unsaved ──debounce──▶ saving ──ok──▶ saved
 *                      ▲                    │
 *                      │                    ├─409──▶ conflict ──resolve──▶ idle
 *                      │                    └─Netz/5xx──▶ error ──retry/online──▶ saving
 *                      └──typing (während saving: neue Änderung markiert erneut unsaved)
 *
 * Entscheidungen, die bewusst so getroffen sind:
 *
 * - **Kein localStorage/sessionStorage.** Patiententexte bleiben ausschliesslich auf
 *   dem Server und in diesem React-State. Der Entwurf wird nach einem Neuladen vom
 *   Server geladen; ein Browserabsturz ohne letzte Speicherung verliert maximal die
 *   Tastatur-Eingaben seit dem letzten erfolgreichen Save (siehe `beforeunload`-Hinweis).
 * - **beforeunload-Warnung**, solange `unsaved | saving | error` gilt — also genau dann,
 *   wenn der Server den aktuellen Text noch nicht kennt. Nach `saved` warnt nichts.
 * - **Versionsprüfung (expectedVersion).** Der Hook merkt sich die zuletzt vom Server
 *   bestätigte `draftVersion`. Parallel gespeicherte Änderungen führen zu 409 statt zu
 *   stillem Überschreiben.
 * - **Letzter Schreibvorgang gewinnt innerhalb dieser Instanz**, über eine Sequenznummer:
 *   Antworten, die zu einem inzwischen überholten Text gehören, werden verworfen.
 * - **Netzausfall** führt zu `error` mit erneutem Versuch; `online` und ein expliziter
 *   `retry()` stoßen den nächsten Speicherversuch an, sobald wieder Verbindung da ist.
 */

export type DraftSaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved' | 'error' | 'conflict'

export interface DraftConflictState {
  /** Text, den der Server zum Zeitpunkt des Konflikts hält. */
  serverContent: string
  /** Fassung, die lokal bearbeitet wurde und noch nicht gespeichert ist. */
  localContent: string
  serverVersion: number
  serverUpdatedBy: string | null
  serverUpdatedAt: string | null
}

export interface UseDocumentDraftOptions {
  /** null, solange kein Entwurf geöffnet ist — dann ist der Hook inaktiv. */
  documentId: number | null
  /** Text, mit dem die Bearbeitung beginnt (Serverstand: draftContent/content/aiDraft). */
  initialContent: string
  /** Zuletzt vom Server gesehene Version; Grundlage der Konfliktprüfung. */
  initialVersion: number
  enabled: boolean
  /** true, solange ungesicherte Änderungen bestehen (beforeunload-Warnung). */
  save: (
    documentId: number,
    content: string,
    expectedVersion: number,
  ) => Promise<{
    draftContent: string | null
    draftVersion: number
    draftUpdatedBy: string | null
    draftUpdatedAt: string | null
  }>
  /** Verzögerung bis zum automatischen Speichern. */
  debounceMs?: number
  onError?: (message: unknown) => void
}

export interface UseDocumentDraft {
  content: string
  setContent: (next: string) => void
  status: DraftSaveStatus
  /** true, solange Änderungen nicht (erfolgreich) gesichert sind. */
  dirty: boolean
  error: unknown
  conflict: DraftConflictState | null
  /** Zuletzt erfolgreich gespeicherter Zeitpunkt (ISO) und Bearbeiter. */
  savedAt: string | null
  savedBy: string | null
  version: number
  /** Sofort speichern (z. B. beim Freigeben oder Verlassen). */
  flush: () => Promise<boolean>
  /** Erneut versuchen nach einem Fehler. */
  retry: () => void
  /** 'server': Serverstand übernehmen und verwerfen. 'keep': eigene Fassung bewahren. */
  resolveConflict: (choice: 'server' | 'keep') => void
  /** Lokalen Bearbeitungsstand verwerfen (zurück auf den Serverstand). */
  discard: () => void
}

const DEFAULT_DEBOUNCE_MS = 1200

export function useDocumentDraft({
  documentId,
  initialContent,
  initialVersion,
  enabled,
  save,
  debounceMs = DEFAULT_DEBOUNCE_MS,
  onError,
}: UseDocumentDraftOptions): UseDocumentDraft {
  const [content, setContentState] = useState(initialContent)
  const [status, setStatus] = useState<DraftSaveStatus>('idle')
  const [error, setError] = useState<unknown>(null)
  const [conflict, setConflict] = useState<DraftConflictState | null>(null)
  const [savedAt, setSavedAt] = useState<string | null>(null)
  const [savedBy, setSavedBy] = useState<string | null>(null)
  const [version, setVersion] = useState(initialVersion)

  // Refs statt State: werden im Debounce-/Request-Pfad gebraucht, ohne Re-Render auszulösen.
  const versionRef = useRef(initialVersion)
  const contentRef = useRef(initialContent)
  const lastSavedRef = useRef(initialContent)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inFlightRef = useRef(false)
  const pendingRef = useRef<Promise<boolean> | null>(null)
  const seqRef = useRef(0)
  const docIdRef = useRef(documentId)
  const enabledRef = useRef(enabled)
  docIdRef.current = documentId
  enabledRef.current = enabled

  // Dokumentwechsel (anderer Entwurf): Zustand verwerfen und neu laden.
  // Bewusst nur an `documentId` gekoppelt: der Elternteil schreibt nach jedem Save das
  // Serverergebnis zurück (`initialContent`/`initialVersion`). Würde man auch darauf
  // resetten, würde eine noch laufende Antwort den inzwischen weiter getippten Text
  // überschreiben und die Statusanzeige zurücksetzen.
  const initializedDocIdRef = useRef(documentId)
  useEffect(() => {
    if (initializedDocIdRef.current === documentId) return
    initializedDocIdRef.current = documentId
    contentRef.current = initialContent
    lastSavedRef.current = initialContent
    versionRef.current = initialVersion
    seqRef.current += 1
    inFlightRef.current = false
    pendingRef.current = null
    setContentState(initialContent)
    setVersion(initialVersion)
    setStatus('idle')
    setError(null)
    setConflict(null)
    setSavedAt(null)
    setSavedBy(null)
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = null
  }, [documentId, initialContent, initialVersion])

  const setContent = useCallback((next: string) => {
    if (!enabledRef.current) return
    contentRef.current = next
    setContentState(next)
    if (next === lastSavedRef.current) {
      // Zurück auf den gesicherten Stand getippt: kein Pending-Status, kein Save.
      setStatus('saved')
      setError(null)
      setConflict(null)
      return
    }
    setStatus('unsaved')
    setError(null)
    setConflict(null)
  }, [])

  const performSave = useCallback(async (): Promise<boolean> => {
    const docId = docIdRef.current
    if (docId == null || !enabledRef.current) return true
    if (pendingRef.current) {
      // Nur ein Schreibvorgang gleichzeitig; den laufenden mitverwerten.
      return pendingRef.current
    }

    const text = contentRef.current
    if (text === lastSavedRef.current) {
      setStatus('saved')
      return true
    }

    inFlightRef.current = true
    const seq = ++seqRef.current
    setStatus('saving')
    const run = async (): Promise<boolean> => {
      try {
        const saved = await save(docId, text, versionRef.current)
        // Überholte Antwort verwerfen (Text wurde inzwischen weiter bearbeitet).
        if (seq !== seqRef.current) return false
        lastSavedRef.current = text
        versionRef.current = saved.draftVersion
        setVersion(saved.draftVersion)
        setSavedAt(saved.draftUpdatedAt ?? null)
        setSavedBy(saved.draftUpdatedBy ?? null)
        setError(null)
        setConflict(null)
        // Während des Speicherns neu getippt? Dann sofort wieder als 'unsaved' führen.
        setStatus(contentRef.current === lastSavedRef.current ? 'saved' : 'unsaved')
        return true
      } catch (e) {
        if (seq !== seqRef.current) return false
        if (e instanceof DraftConflictError) {
          setConflict({
            serverContent: e.conflict.serverContent ?? '',
            localContent: contentRef.current,
            serverVersion: e.conflict.serverVersion ?? versionRef.current,
            serverUpdatedBy: e.conflict.serverUpdatedBy ?? null,
            serverUpdatedAt: e.conflict.serverUpdatedAt ?? null,
          })
          setStatus('conflict')
          setError(null)
          return false
        }
        // 403/404/413/415 sind dauerhaft (Rechte, Status, Payload) — ein Retry bringt
        // nichts, aber der Zustand bleibt "ungesichert", damit die Warnung stehen bleibt.
        setError(e)
        setStatus('error')
        if (!(e instanceof ApiError && [400, 403, 404, 413, 415].includes(e.status))) {
          onError?.(e)
        }
        return false
      } finally {
        inFlightRef.current = false
        pendingRef.current = null
      }
    }
    pendingRef.current = run()
    return pendingRef.current
  }, [save, onError])

  const scheduleSave = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      timerRef.current = null
      void performSave()
    }, debounceMs)
  }, [performSave, debounceMs])

  /**
   * Sofort sichern (z. B. vor der Freigabe). Wartet einen laufenden Save ab und
   * sichert danach erneut, falls währenddessen weiter getippt wurde. Liefert false,
   * wenn der Stand nicht gesichert ist — dann darf der Aufrufer nicht freigeben.
   */
  const flush = useCallback(async (): Promise<boolean> => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    const pending = pendingRef.current
    if (pending) await pending
    // Der erste Durchlauf kann veraltet sein (während des Speicherns weiter getippt).
    return performSave()
  }, [performSave])

  // Nur für Fehler (Netz/5xx). Ein unaufgeloester Konflikt wird bewusst *nicht*
  // automatisch neu gesendet — das waere genau das stille Ueberschreiben, das der
  // Konfliktdialog verhindern soll.
  const retry = useCallback(() => {
    if (conflict) return
    setError(null)
    void performSave()
  }, [performSave, conflict])

  const discard = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    contentRef.current = lastSavedRef.current
    setContentState(lastSavedRef.current)
    setError(null)
    setConflict(null)
    setStatus('saved')
  }, [])

  const resolveConflict = useCallback(
    (choice: 'server' | 'keep') => {
      const current = conflict
      if (!current) return
      if (choice === 'server') {
        // Serverstand übernehmen: lokale Änderungen verwerfen, neu laden.
        contentRef.current = current.serverContent
        lastSavedRef.current = current.serverContent
        versionRef.current = current.serverVersion
        setVersion(current.serverVersion)
        setContentState(current.serverContent)
        setSavedAt(current.serverUpdatedAt)
        setSavedBy(current.serverUpdatedBy)
        setConflict(null)
        setError(null)
        setStatus('saved')
        return
      }
      // Eigene Fassung bewahren: gegen den aktuellen Serverstand neu speichern.
      // Explizite, bewusste Überschreibung — der Serverstand bleibt im Konflikt
      // sichtbar, bis der Nutzer bestätigt.
      versionRef.current = current.serverVersion
      setConflict(null)
      setStatus('unsaved')
      void performSave()
    },
    [conflict, performSave],
  )

  // Debounce bei jeder Aenderung anstoßen.
  useEffect(() => {
    if (!enabled) return
    if (status !== 'unsaved') return
    scheduleSave()
  }, [content, status, enabled, scheduleSave])

  // Wieder anlaufen, sobald die Verbindung zurückkommt (Netzausfall-Fall).
  useEffect(() => {
    if (!enabled) return
    const onOnline = () => {
      if (contentRef.current !== lastSavedRef.current && !conflict) {
        void performSave()
      }
    }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [enabled, performSave, conflict])

  const dirty = status === 'unsaved' || status === 'saving' || status === 'error' || conflict != null

  // Verlassen mit ungesicherten Änderungen warnen. Patiententext wird dabei
  // nirgends persistiert — nur gemeldet, dass etwas verloren ginge.
  useEffect(() => {
    if (!dirty) return
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  // Timer beim Aendern/Abbauen des Dokuments sauber abraeumen.
  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current)
    },
    [],
  )

  return useMemo(
    () => ({
      content,
      setContent,
      status,
      dirty,
      error,
      conflict,
      savedAt,
      savedBy,
      version,
      flush,
      retry,
      resolveConflict,
      discard,
    }),
    [
      content,
      setContent,
      status,
      dirty,
      error,
      conflict,
      savedAt,
      savedBy,
      version,
      flush,
      retry,
      resolveConflict,
      discard,
    ],
  )
}
