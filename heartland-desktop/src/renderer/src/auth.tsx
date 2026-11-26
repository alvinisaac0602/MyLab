import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { SessionUser } from '@shared/types'
import type { PermissionKey } from '@shared/permissions'
import { call, setUnauthenticatedHandler } from './api'

interface AuthState {
  user: SessionUser | null
  needsSetup: boolean
  loading: boolean
  notice: string | null
  login: (username: string, password: string) => Promise<void>
  setup: (v: { username: string; fullName: string; email: string; password: string }) => Promise<void>
  logout: () => Promise<void>
  can: (p: PermissionKey) => boolean
}

const Ctx = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null)
  const [needsSetup, setNeedsSetup] = useState(false)
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    setUnauthenticatedHandler(() => {
      setUser(null)
      setNotice('Your session has ended. Please sign in again.')
    })
    call<boolean>('auth:needsSetup')
      .then(setNeedsSetup)
      .finally(() => setLoading(false))
    return () => setUnauthenticatedHandler(null)
  }, [])

  const login = useCallback(async (username: string, password: string) => {
    setUser(await call<SessionUser>('auth:login', { username, password }))
    setNotice(null)
  }, [])
  const setup = useCallback(async (v: { username: string; fullName: string; email: string; password: string }) => {
    setUser(await call<SessionUser>('auth:setup', v))
    setNeedsSetup(false)
  }, [])
  const logout = useCallback(async () => {
    await call('auth:logout').catch(() => undefined)
    setUser(null)
    setNotice(null)
  }, [])

  const value = useMemo<AuthState>(
    () => ({ user, needsSetup, loading, notice, login, setup, logout, can: (p) => !!user?.permissions.includes(p) }),
    [user, needsSetup, loading, notice, login, setup, logout]
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useAuth(): AuthState {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAuth outside AuthProvider')
  return v
}
