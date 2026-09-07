import { createContext, useContext, useEffect, useState } from 'react'
import { api, onUnauthenticated } from './api'
import type { LoginResponse } from './types'

interface AuthContextValue {
  user: LoginResponse | null
  checking: boolean
  login: (login: LoginResponse) => void
  logout: () => void
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  checking: true,
  login: () => undefined,
  logout: () => undefined,
})

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<LoginResponse | null>(null)
  const [checking, setChecking] = useState(true)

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
    setUser(loginResponse)
  }

  const logout = () => {
    void api.logout().catch(() => undefined)
    setUser(null)
  }

  return <AuthContext.Provider value={{ user, checking, login, logout }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}
