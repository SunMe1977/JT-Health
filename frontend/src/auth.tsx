import { createContext, useContext, useEffect, useState } from 'react'
import { api, onUnauthenticated } from './api'
import { t } from './i18n'
import type { LoginResponse } from './types'

interface AuthContextValue {
  user: LoginResponse | null
  checking: boolean
  loggingOut: boolean
  logoutError: string | null
  login: (login: LoginResponse) => void
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  checking: true,
  loggingOut: false,
  logoutError: null,
  login: () => undefined,
  logout: async () => undefined,
})

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<LoginResponse | null>(null)
  const [checking, setChecking] = useState(true)
  const [loggingOut, setLoggingOut] = useState(false)
  const [logoutError, setLogoutError] = useState<string | null>(null)

  useEffect(() => {
    api
      .me()
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setChecking(false))
  }, [])

  useEffect(() => {
    const unsubscribe = onUnauthenticated(() => setUser(null))
    return unsubscribe
  }, [])

  const login = (loginResponse: LoginResponse) => {
    setLogoutError(null)
    setUser(loginResponse)
  }

  const logout = async () => {
    if (loggingOut) return
    setLoggingOut(true)
    setLogoutError(null)
    try {
      await api.logout()
      setUser(null)
    } catch (e) {
      setLogoutError(e instanceof Error && e.message ? e.message : t('auth.logoutFailed'))
    } finally {
      setLoggingOut(false)
    }
  }

  return (
    <AuthContext.Provider value={{ user, checking, loggingOut, logoutError, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
