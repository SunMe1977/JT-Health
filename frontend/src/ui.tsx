import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'

/* ---------- Toasts ---------- */

interface Toast {
  id: number
  kind: 'success' | 'error' | 'info'
  message: string
}

const ToastContext = createContext<{ notify: (message: string, kind?: Toast['kind']) => void }>({
  notify: () => undefined,
})

export function useToast() {
  return useContext(ToastContext)
}

let toastSeq = 1

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])

  const notify = useCallback((message: string, kind: Toast['kind'] = 'info') => {
    const id = toastSeq++
    setToasts((list) => [...list.slice(-3), { id, kind, message }])
    window.setTimeout(() => {
      setToasts((list) => list.filter((t) => t.id !== id))
    }, 4500)
  }, [])

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`} role="status">
            {t.message}
            <button
              className="toast-close"
              aria-label="Mitteilung schließen"
              onClick={() => setToasts((list) => list.filter((x) => x.id !== t.id))}
            >
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  )
}

/* ---------- Modal ---------- */

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string
  onClose: () => void
  children: React.ReactNode
}) {
  const boxRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const first = boxRef.current?.querySelector('input, textarea') as HTMLElement | null
    first?.focus()
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} ref={boxRef}>
        <div className="patient-row">
          <b>{title}</b>
          <button className="secondary" aria-label="Dialog schließen" onClick={onClose}>
            ×
          </button>
        </div>
        <div style={{ marginTop: 12 }}>{children}</div>
      </div>
    </div>
  )
}

/* ---------- Skeleton ---------- */

export function Skeleton({ lines = 3, label = 'Wird geladen' }: { lines?: number; label?: string }) {
  return (
    <div className="skeleton-wrap" aria-label={label} role="status">
      <span className="sr-only">{label} …</span>
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className="skeleton" style={{ width: `${96 - i * 9}%` }} />
      ))}
    </div>
  )
}

/* ---------- Empty-State mit CTA ---------- */

export function EmptyState({
  title,
  hint,
  actionLabel,
  onAction,
  actionTo,
}: {
  title: string
  hint?: string
  actionLabel?: string
  onAction?: () => void
  actionTo?: string
}) {
  return (
    <div className="card empty-state">
      <div className="empty-icon" aria-hidden="true">
        ◌
      </div>
      <b>{title}</b>
      {hint && <p className="muted">{hint}</p>}
      {actionLabel && actionTo && (
        <a className="link-btn" href={actionTo}>
          {actionLabel}
        </a>
      )}
      {actionLabel && !actionTo && (
        <button className="secondary" onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  )
}

/* ---------- Avatar mit Initialen ---------- */

const AVATAR_COLORS = ['#0f766e', '#0369a1', '#7c3aed', '#b45309', '#be123c', '#15803d']

export function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase()
}

function avatarColor(name: string): string {
  let hash = 0
  for (const ch of name) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
  return AVATAR_COLORS[hash % AVATAR_COLORS.length]
}

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  return (
    <span
      className="avatar"
      aria-hidden="true"
      style={{ background: avatarColor(name), width: size, height: size, fontSize: size * 0.38 }}
    >
      {initialsOf(name)}
    </span>
  )
}

/* ---------- Struktur-Check (KI-Herkunft sichtbar machen) ---------- */

const CHECK_SECTIONS = ['Befund', 'Behandlung', 'Verlauf', 'Empfehlung']

export function MarkerChecklist({ text }: { text: string | null | undefined }) {
  const hay = text ?? ''
  return (
    <div className="marker-check">
      <b>Struktur-Check</b>
      <ul>
        {CHECK_SECTIONS.map((s) => {
          const ok = hay.includes(s)
          return (
            <li key={s} className={ok ? 'ok' : 'missing'}>
              <span aria-hidden="true">{ok ? '✓' : '○'}</span> {s}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/* ---------- Vorher/Nachher-Vergleich ---------- */

export function DocCompare({ draft, source }: { draft: string; source: string }) {
  const [mode, setMode] = useState<'draft' | 'source' | 'split'>('draft')
  return (
    <div>
      <div className="view-toggle" role="tablist" aria-label="Ansicht" style={{ margin: '10px 0' }}>
        <button
          role="tab"
          aria-selected={mode === 'draft'}
          className={mode === 'draft' ? 'active' : ''}
          onClick={() => setMode('draft')}
        >
          Entwurf
        </button>
        <button
          role="tab"
          aria-selected={mode === 'source'}
          className={mode === 'source' ? 'active' : ''}
          onClick={() => setMode('source')}
        >
          Eingabe
        </button>
        <button
          role="tab"
          aria-selected={mode === 'split'}
          className={mode === 'split' ? 'active' : ''}
          onClick={() => setMode('split')}
        >
          Vergleich
        </button>
      </div>
      {mode === 'draft' && <pre className="draft">{draft}</pre>}
      {mode === 'source' && (
        <>
          <b>Eingabe</b>
          <pre className="draft">{source}</pre>
        </>
      )}
      {mode === 'split' && (
        <div className="split">
          <div>
            <b>Eingabe</b>
            <pre className="draft">{source}</pre>
          </div>
          <div>
            <b>Entwurf</b>
            <pre className="draft">{draft}</pre>
          </div>
        </div>
      )}
    </div>
  )
}

/* ---------- Fehlerbox mit Retry ---------- */

export function ErrorPanel({
  message,
  onRetry,
  retryLabel = 'Erneut versuchen',
}: {
  message: string
  onRetry?: () => void
  retryLabel?: string
}) {
  return (
    <div className="error" role="alert">
      {message}
      {onRetry && (
        <button className="secondary" style={{ marginLeft: 12 }} onClick={onRetry}>
          {retryLabel}
        </button>
      )}
    </div>
  )
}
