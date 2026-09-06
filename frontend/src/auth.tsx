import React, { createContext, useContext } from 'react'
import { clearSession, getUser, setSession } from './api'
import type { LoginResponse } from './types'

interface AuthContextValue {
  user: LoginResponse | null
  login: (login: LoginResponse) => void
  logout: () => void
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  login: () => undefined,
  logout: () => undefined,
})

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = React.useState<LoginResponse | null>(getUser())

  const login = (loginResponse: LoginResponse) => {
    setSession(loginResponse)
    setUser(loginResponse)
  }

  const logout = () => {
    clearSession()
    setUser(null)
    window.location.href = '/login'
  }

  return <AuthContext.Provider value={{ user, login, logout }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}
