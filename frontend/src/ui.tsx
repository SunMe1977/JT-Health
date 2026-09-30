import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { normalizeLineBreaks } from './format'
import { t, useT } from './i18n'

/* ---------- Icons (inline SVG, dekorativ) ---------- */

export type IconName =
  | 'home'
  | 'users'
  | 'calendar'
  | 'doc'
  | 'approval'
  | 'audit'
  | 'gear'
  | 'shield'
  | 'search'
  | 'print'
  | 'download'
  | 'plus'
  | 'check'
  | 'x'
  | 'edit'
  | 'menu'
  | 'logout'
  | 'sparkles'
  | 'chat'
  | 'play'
  | 'sun'
  | 'moon'
  | 'monitor'
  | 'mic'

const ICON_PATHS: Record<IconName, React.ReactNode> = {
  home: (
    <>
      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <polyline points="9 22 9 12 15 12 15 22" />
    </>
  ),
  users: (
    <>
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
    </>
  ),
  doc: (
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="9" y1="13" x2="15" y2="13" />
      <line x1="9" y1="17" x2="15" y2="17" />
    </>
  ),
  approval: (
    <>
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <polyline points="22 4 12 14.01 9 11.01" />
    </>
  ),
  audit: (
    <>
      <circle cx="12" cy="12" r="10" />
      <polyline points="12 6 12 12 16 14" />
    </>
  ),
  gear: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </>
  ),
  shield: <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />,
  search: (
    <>
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </>
  ),
  print: (
    <>
      <polyline points="6 9 6 2 18 2 18 9" />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <rect x="6" y="14" width="12" height="8" />
    </>
  ),
  download: (
    <>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </>
  ),
  plus: (
    <>
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </>
  ),
  check: <polyline points="20 6 9 17 4 12" />,
  x: (
    <>
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </>
  ),
  edit: (
    <>
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
    </>
  ),
  menu: (
    <>
      <line x1="3" y1="6" x2="21" y2="6" />
      <line x1="3" y1="12" x2="21" y2="12" />
      <line x1="3" y1="18" x2="21" y2="18" />
    </>
  ),
  logout: (
    <>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </>
  ),
  sparkles: <path d="M12 3c.6 4.8 2.2 6.4 7 7-4.8.6-6.4 2.2-7 7-.6-4.8-2.2-6.4-7-7 4.8-.6 6.4-2.2 7-7z" />,
  chat: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />,
  play: <polygon points="6 3 20 12 6 21 6 3" />,
  sun: (
    <>
      <circle cx="12" cy="12" r="5" />
      <line x1="12" y1="1" x2="12" y2="3" />
      <line x1="12" y1="21" x2="12" y2="23" />
      <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" />
      <line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
      <line x1="1" y1="12" x2="3" y2="12" />
      <line x1="21" y1="12" x2="23" y2="12" />
      <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" />
      <line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
    </>
  ),
  moon: <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />,
  monitor: (
    <>
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <line x1="8" y1="21" x2="16" y2="21" />
      <line x1="12" y1="17" x2="12" y2="21" />
    </>
  ),
  mic: (
    <>
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" y1="19" x2="12" y2="22" />
    </>
  ),
}

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className="icon"
    >
      {ICON_PATHS[name]}
    </svg>
  )
}

/* ---------- Toasts ---------- */

interface Toast {
  id: number
  kind: 'success' | 'error' | 'info'
  message: string
  createdAt: number
  paused?: boolean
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
  useT()

  const notify = useCallback((message: string, kind: Toast['kind'] = 'info') => {
    const id = toastSeq++
    setToasts((list) => [...list.slice(-3), { id, kind, message, createdAt: Date.now() }])
    // Auto-Dismiss passend zur 4.5s-Progress-Animation: permanente Toasts
    // wuerden sonst Buttons ueberlagern und Klicks blockieren (E2E/mobile).
    window.setTimeout(() => {
      setToasts((list) => list.filter((t) => t.id !== id))
    }, 4500)
  }, [])

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div className="toasts" aria-live="polite">
        {toasts.map((toast) => {
          const age = Date.now() - toast.createdAt
          const progress = Math.min(100, (age / 4500) * 100)
          return (
            <div
              key={toast.id}
              className={`toast toast-${toast.kind}`}
              role="status"
              onMouseEnter={() =>
                setToasts((list) => list.map((x) => (x.id === toast.id ? { ...x, paused: true } : x)))
              }
              onMouseLeave={() =>
                setToasts((list) => list.map((x) => (x.paused ? { ...x, paused: false } : x)))
              }
            >
              <div className="toast-progress" style={{ width: `${100 - progress}%` }} />
              <div className="toast-content">{toast.message}</div>
              <button
                className="toast-close"
                aria-label={t('ui.toast.close')}
                onClick={() => setToasts((list) => list.filter((x) => x.id !== toast.id))}
              >
                ×
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

/* ---------- Modal ---------- */
const openModals: HTMLDivElement[] = []
let previousBodyOverflow = ''

export function Modal({
  title,
  onClose,
  children,
  initialFocusSelector,
  footer,
}: {
  title: string
  onClose: () => void
  children: React.ReactNode
  initialFocusSelector?: string
  footer?: React.ReactNode
}) {
  const boxRef = useRef<HTMLDivElement>(null)
  const titleId = useId()
  const previousFocus = useRef<HTMLElement | null>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useT()

  useEffect(() => {
    const box = boxRef.current
    if (!box) return
    if (openModals.length === 0) {
      previousBodyOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    }
    openModals.push(box)
    previousFocus.current = document.activeElement as HTMLElement | null
    const onKey = (e: KeyboardEvent) => {
      if (openModals.at(-1) !== box) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        closeRef.current()
      }
      if (e.key !== 'Tab' || !boxRef.current) return
      const focusable = Array.from(
        boxRef.current.querySelectorAll<HTMLElement>(
          'button, input, textarea, select, a[href], [tabindex]:not([tabindex="-1"])',
        ),
      ).filter(
        (element) =>
          !element.hasAttribute('disabled') &&
          element.tabIndex >= 0 &&
          !element.closest('[hidden], [inert]') &&
          getComputedStyle(element).display !== 'none',
      )
      if (focusable.length === 0) {
        e.preventDefault()
        box.focus()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (e.shiftKey && (document.activeElement === first || !box.contains(document.activeElement))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (document.activeElement === last || !box.contains(document.activeElement))) {
        e.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    const first =
      (initialFocusSelector ? boxRef.current?.querySelector<HTMLElement>(initialFocusSelector) : null) ??
      boxRef.current?.querySelector<HTMLElement>(
        'input, textarea, select, button, a[href], [tabindex]:not([tabindex="-1"])',
      )
    ;(first ?? box).focus({ preventScroll: true })
    return () => {
      document.removeEventListener('keydown', onKey)
      const wasTop = openModals.at(-1) === box
      const index = openModals.indexOf(box)
      if (index >= 0) openModals.splice(index, 1)
      if (openModals.length === 0) document.body.style.overflow = previousBodyOverflow
      if (wasTop && previousFocus.current?.isConnected) previousFocus.current.focus({ preventScroll: true })
    }
  }, [initialFocusSelector])

  return createPortal(
    <div
      className="modal-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className={footer ? 'modal modal-with-footer' : 'modal'}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={boxRef}
        tabIndex={-1}
      >
        <div className="patient-row">
          <b id={titleId}>{title}</b>
          <button className="secondary" aria-label={t('ui.modal.close')} onClick={onClose}>
            ×
          </button>
        </div>
        <div className={footer ? 'modal-scroll-body' : undefined} style={{ marginTop: 12 }}>
          {children}
        </div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

/* ---------- Seitenkopf (einheitliche Struktur: Titel → Kontext → Aktion) ---------- */

export function PageHeader({
  icon,
  title,
  context,
  actions,
  backTo,
  backLabel = '← Zurück',
}: {
  icon: IconName
  title: string
  context?: React.ReactNode
  actions?: React.ReactNode
  backTo?: string
  backLabel?: string
}) {
  return (
    <>
      {backTo && (
        <Link className="back-link" to={backTo}>
          {backLabel}
        </Link>
      )}
      <div className="page-head">
        <h2>
          <Icon name={icon} />
          {title}
        </h2>
        {actions}
      </div>
      {context != null && (
        <p className="muted" style={{ margin: '0 0 12px' }}>
          {context}
        </p>
      )}
    </>
  )
}

/* ---------- Bestätigungsdialog (Standard: ruhig, destruktiv klar markiert) ---------- */

export function ConfirmDialog({
  title,
  body,
  confirmLabel,
  onConfirm,
  onCancel,
  busy = false,
  busyLabel = 'Wird ausgeführt …',
  danger = false,
}: {
  title: string
  body: React.ReactNode
  confirmLabel: string
  onConfirm: () => void
  onCancel: () => void
  busy?: boolean
  busyLabel?: string
  danger?: boolean
}) {
  return (
    <Modal title={title} onClose={onCancel}>
      <div>{body}</div>
      <div className="row" style={{ marginTop: 12 }}>
        <button className={danger ? 'danger' : undefined} disabled={busy} onClick={onConfirm}>
          {busy ? busyLabel : confirmLabel}
        </button>
        <button className="secondary" disabled={busy} onClick={onCancel}>
          Abbrechen
        </button>
      </div>
    </Modal>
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
  icon = 'doc',
}: {
  title: string
  hint?: string
  actionLabel?: string
  onAction?: () => void
  actionTo?: string
  icon?: IconName
}) {
  return (
    <div className="card empty-state">
      <div className="empty-icon" aria-hidden="true">
        <Icon name={icon} size={24} />
      </div>
      <b>{title}</b>
      {hint && <p className="muted">{hint}</p>}
      {actionLabel && actionTo && (
        <Link className="link-btn" to={actionTo}>
          {actionLabel}
        </Link>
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

export function MarkerChecklist({ text }: { text: string | null | undefined }) {
  useT()
  const hay = normalizeLineBreaks(text ?? '')
  // Generated texts are German; the check accepts the German marker or its translation.
  const sections = [
    { canonical: 'Befund', label: t('ui.struct.befund') },
    { canonical: 'Behandlung', label: t('ui.struct.behandlung') },
    { canonical: 'Verlauf', label: t('ui.struct.verlauf') },
    { canonical: 'Empfehlung', label: t('ui.struct.empfehlung') },
  ]
  return (
    <div className="marker-check">
      <b>{t('ui.struct.title')}</b>
      <ul>
        {sections.map((s) => {
          const ok = hay.includes(s.canonical) || hay.includes(s.label)
          return (
            <li key={s.canonical} className={ok ? 'ok' : 'missing'}>
              <span aria-hidden="true">{ok ? '✓' : '○'}</span> {s.label}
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
  useT()
  const cleanDraft = normalizeLineBreaks(draft)
  const cleanSource = normalizeLineBreaks(source)
  const modes = [
    { key: 'draft', label: t('ui.compare.draft'), icon: 'doc' },
    { key: 'source', label: t('ui.compare.source'), icon: 'edit' },
    { key: 'split', label: t('ui.compare.split'), icon: 'search' },
  ] as const
  const activeIndex = modes.findIndex((m) => m.key === mode)
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
    e.preventDefault()
    const dir = e.key === 'ArrowRight' ? 1 : -1
    const next = modes[(activeIndex + dir + modes.length) % modes.length]
    setMode(next.key)
    document.getElementById(`doccompare-tab-${next.key}`)?.focus()
  }
  return (
    <div>
      <div
        className="view-toggle"
        role="tablist"
        aria-label={t('ui.compare.view')}
        style={{ margin: '10px 0' }}
        onKeyDown={onKeyDown}
      >
        {modes.map((m, i) => (
          <button
            key={m.key}
            id={`doccompare-tab-${m.key}`}
            role="tab"
            aria-selected={mode === m.key}
            aria-controls="doccompare-panel"
            tabIndex={i === activeIndex ? 0 : -1}
            className={mode === m.key ? 'active' : ''}
            onClick={() => setMode(m.key)}
          >
            <Icon name={m.icon} size={14} />
            {m.label}
          </button>
        ))}
      </div>
      <div id="doccompare-panel" role="tabpanel" aria-label={t('ui.compare.panel')}>
        {mode === 'draft' && <pre className="draft">{cleanDraft}</pre>}
        {mode === 'source' && (
          <>
            <b>{t('ui.compare.source')}</b>
            <pre className="draft">{cleanSource}</pre>
          </>
        )}
        {mode === 'split' && (
          <div className="split">
            <div>
              <b>{t('ui.compare.source')}</b>
              <pre className="draft">{cleanSource}</pre>
            </div>
            <div>
              <b>{t('ui.compare.draft')}</b>
              <pre className="draft">{cleanDraft}</pre>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/* ---------- Fehlerbox mit Retry ---------- */

export function ErrorPanel({
  message,
  onRetry,
  retryLabel = t('shared.retry'),
}: {
  message: string
  onRetry?: () => void
  retryLabel?: string
}) {
  useT()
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
