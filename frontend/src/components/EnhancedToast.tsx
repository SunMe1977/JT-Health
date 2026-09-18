import { useToast } from '../ui'
import { motion, AnimatePresence } from 'framer-motion'
import { X, CheckCircle, AlertCircle, Info, Loader2 } from 'lucide-react'
import { useCallback, useState } from 'react'

interface Toast {
  id: number
  kind: 'success' | 'error' | 'info' | 'loading'
  message: string
  createdAt: number
  paused?: boolean
  action?: {
    label: string
    onClick: () => void
  }
  duration?: number
}

export function useEnhancedToast() {
  const { notify } = useToast()
  const [toasts, setToasts] = useState<Toast[]>([])

  const showToast = useCallback(
    (
      message: string,
      kind: Toast['kind'] = 'info',
      options: {
        duration?: number
        action?: Toast['action']
        onClose?: () => void
      } = {},
    ) => {
      const id = Date.now()
      const toast: Toast = {
        id,
        kind,
        message,
        createdAt: Date.now(),
        duration: options.duration ?? (kind === 'loading' ? Infinity : 5000),
        action: options.action,
      }

      setToasts((prev) => [...prev.slice(-4), toast])
      notify(message, kind === 'loading' ? 'info' : kind)

      if (toast.duration && toast.duration !== Infinity) {
        setTimeout(() => {
          setToasts((prev) => prev.filter((t) => t.id !== id))
        }, toast.duration)
      }

      return id
    },
    [notify],
  )

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const dismissAll = useCallback(() => {
    setToasts([])
  }, [])

  const updateToast = useCallback((id: number, updates: Partial<Toast>) => {
    setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, ...updates } : t)))
  }, [])

  const success = useCallback(
    (message: string, options?: Parameters<typeof showToast>[2]) => showToast(message, 'success', options),
    [showToast],
  )
  const error = useCallback(
    (message: string, options?: Parameters<typeof showToast>[2]) => showToast(message, 'error', options),
    [showToast],
  )
  const info = useCallback(
    (message: string, options?: Parameters<typeof showToast>[2]) => showToast(message, 'info', options),
    [showToast],
  )
  const loading = useCallback(
    (message: string, options?: Parameters<typeof showToast>[2]) =>
      showToast(message, 'loading', { ...options, duration: Infinity }),
    [showToast],
  )

  return { toasts, showToast, dismiss, dismissAll, updateToast, success, error, info, loading }
}

interface ToastContainerProps {
  toasts: Toast[]
  onDismiss: (id: number) => void
  position?: 'top-right' | 'top-left' | 'bottom-right' | 'bottom-left' | 'top-center' | 'bottom-center'
  maxToasts?: number
}

export function ToastContainer({
  toasts,
  onDismiss,
  position = 'top-right',
  maxToasts = 5,
}: ToastContainerProps) {
  const visibleToasts = toasts.slice(-maxToasts)

  const positionClasses = {
    'top-right': 'toast-top-right',
    'top-left': 'toast-top-left',
    'bottom-right': 'toast-bottom-right',
    'bottom-left': 'toast-bottom-left',
    'top-center': 'toast-top-center',
    'bottom-center': 'toast-bottom-center',
  }

  const icons = {
    success: CheckCircle,
    error: AlertCircle,
    info: Info,
    loading: Loader2,
  }

  return (
    <AnimatePresence>
      <div
        className={`toast-container ${positionClasses[position]}`}
        role="region"
        aria-label="Benachrichtigungen"
        aria-live="polite"
      >
        {visibleToasts.map((toast) => {
          const IconComponent = icons[toast.kind]
          const age = Date.now() - toast.createdAt
          const progress =
            toast.duration && toast.duration !== Infinity ? Math.min(100, (age / toast.duration) * 100) : 0

          const toastColor = getToastColor(toast.kind)

          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, x: 300, scale: 0.9 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 300, scale: 0.9 }}
              className={`toast toast-${toast.kind} ${toast.paused ? 'paused' : ''}`}
              style={{ '--toast-progress': `${100 - progress}%` } as React.CSSProperties}
              onMouseEnter={() => onDismiss(toast.id)}
            >
              <div className="toast-icon" style={{ '--toast-color': toastColor } as React.CSSProperties}>
                {toast.kind === 'loading' ? (
                  <Loader2 size={20} className="spinning" />
                ) : (
                  <IconComponent size={20} />
                )}
              </div>

              <div className="toast-content">
                <p className="toast-message">{toast.message}</p>
                {toast.action && (
                  <button className="toast-action" onClick={toast.action.onClick}>
                    {toast.action.label}
                  </button>
                )}
              </div>

              <button
                className="toast-close"
                onClick={() => onDismiss(toast.id)}
                aria-label="Benachrichtigung schließen"
              >
                <X size={16} />
              </button>

              {toast.duration && toast.duration !== Infinity && (
                <motion.div
                  className="toast-progress-bar"
                  initial={{ width: '100%' }}
                  animate={{ width: `${100 - progress}%` }}
                  transition={{ duration: toast.duration ? toast.duration / 1000 : 0, ease: 'linear' }}
                  style={{ '--progress-color': toastColor } as React.CSSProperties}
                />
              )}
            </motion.div>
          )
        })}
      </div>
    </AnimatePresence>
  )
}

function getToastColor(kind: Toast['kind']): string {
  switch (kind) {
    case 'success':
      return '#16794a'
    case 'error':
      return '#b42318'
    case 'loading':
      return '#0f766e'
    default:
      return '#1769aa'
  }
}

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const { toasts, dismiss } = useEnhancedToast()

  return (
    <>
      {children}
      <ToastContainer toasts={toasts} onDismiss={dismiss} />
    </>
  )
}
