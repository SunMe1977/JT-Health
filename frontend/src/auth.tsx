import {
  clearPatientDrafts,
  unlockDraftStorage,
  purgeExpiredDrafts,
  LOGOUT_EVENT_KEY,
  PILOT_MODE,
} from './draftStorage'
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { api, onUnauthenticated } from './api'
import { t } from './i18n'
import type { LoginResponse } from './types'
import { serverDrafts } from './serverDrafts'
import { hasPermission } from './rolePermissions'

interface AuthContextValue {
  user: LoginResponse | null
  checking: boolean
  loggingOut: boolean
  logoutError: string | null
  login: (login: LoginResponse) => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  checking: true,
  loggingOut: false,
  logoutError: null,
  login: async () => undefined,
  logout: async () => undefined,
})

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const authEpoch = useRef(0)
  const [idleWarning, setIdleWarning] = useState(false)
  const continueSession = useRef(() => {})
  const [user, setUser] = useState<LoginResponse | null>(null)
  const [checking, setChecking] = useState(true)
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState<string | null>(null)
  const [draftStatus, setDraftStatus] = useState(serverDrafts.status)
  useEffect(() => serverDrafts.subscribe(() => setDraftStatus(serverDrafts.status())), [])
  useEffect(() => {
    if (!PILOT_MODE || (!draftStatus.pending && !draftStatus.failure)) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [draftStatus])

  useEffect(() => {
    const epoch = authEpoch.current
    let mounted = true
    api
      .me()
      .then(async (current) => {
        if (!mounted || epoch !== authEpoch.current) return
        if (PILOT_MODE && hasPermission(current, 'PATIENT_READ')) await serverDrafts.initialize()
        if (!mounted || epoch !== authEpoch.current) return
        unlockDraftStorage(current)
        purgeExpiredDrafts()
        setUser(current)
      })
      .catch(() => {
        if (mounted && epoch === authEpoch.current) setUser(null)
      })
      .finally(() => {
        if (mounted) setChecking(false)
      })
    return () => {
      mounted = false
    }
  }, [])

  useEffect(() => {
    const unsubscribe = onUnauthenticated(() => {
      authEpoch.current++
      clearPatientDrafts()
      setUser(null)
    })
    return unsubscribe
  }, [])

  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key === LOGOUT_EVENT_KEY && event.newValue) {
        authEpoch.current++
        clearPatientDrafts(false)
        setUser(null)
      }
    }
    window.addEventListener('storage', changed)
    const cleanup = window.setInterval(purgeExpiredDrafts, 60000)
    return () => {
      window.removeEventListener('storage', changed)
      window.clearInterval(cleanup)
    }
  }, [])

  useEffect(() => {
    if (!PILOT_MODE || !user) return
    let lastActivity = Date.now()
    const activity = () => {
      lastActivity = Date.now()
      setIdleWarning(false)
    }
    continueSession.current = activity
    const events = ['pointerdown', 'keydown', 'touchstart']
    events.forEach((event) => window.addEventListener(event, activity))
    const timer = window.setInterval(() => {
      const idle = Date.now() - lastActivity
      setIdleWarning(idle >= 14 * 60000)
      if (idle < 15 * 60000) return
      authEpoch.current++
      clearPatientDrafts()
      setUser(null)
      void api.logout().catch(() => undefined)
    }, 10000)
    return () => {
      events.forEach((event) => window.removeEventListener(event, activity))
      window.clearInterval(timer)
    }
  }, [user])

  const login = async (loginResponse: LoginResponse) => {
    setLogoutError(null)
    authEpoch.current++
    const epoch = authEpoch.current
    if (PILOT_MODE && hasPermission(loginResponse, 'PATIENT_READ')) await serverDrafts.initialize()
    if (epoch !== authEpoch.current) throw new Error('Sitzung wurde beendet')
    unlockDraftStorage(loginResponse)
    purgeExpiredDrafts()
    setUser(loginResponse)
  }

  const logout = async () => {
    if (loggingOut) return
    setLoggingOut(true)
    setLogoutError(null)
    try {
      await api.logout()
      authEpoch.current++
      clearPatientDrafts()
      setUser(null)
    } catch (e) {
      setLogoutError(e instanceof Error && e.message ? e.message : t('auth.logoutFailed'))
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <AuthContext.Provider value={{ user, checking, loggingOut, logoutError, login, logout }}>
      {PILOT_MODE && user && (draftStatus.pending > 0 || draftStatus.failure) && (
        <div role="status" className="hint-bar">
          {draftStatus.failure
            ? 'Ein Entwurf konnte nicht auf dem Server gespeichert werden. Fenster offen lassen und die betroffene Eingabe erneut speichern; bei einem Konflikt die eigene Fassung sichern.'
            : 'Private Entwürfe werden auf dem Server gespeichert …'}
        </div>
      )}
      {idleWarning && user && (
        <div
          role="alert"
          className="card"
          style={{ position: 'fixed', top: 12, left: '10%', right: '10%', zIndex: 10000 }}
        >
          <p>
            Die Sitzung wird wegen Inaktivität in weniger als einer Minute gesperrt. Ungespeicherte lokale
            Entwürfe im Browser werden dabei entfernt. Bereits auf dem Server gespeicherte private Entwürfe
            bleiben höchstens 24 Stunden verfügbar.
          </p>
          <button onClick={() => continueSession.current()}>Weiterarbeiten</button>
        </div>
      )}
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
