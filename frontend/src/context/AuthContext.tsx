import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { setUnauthorizedHandler } from '../services/api'
import * as authService from '../services/authService'
import type { User } from '../types'

interface AuthContextValue {
  /** Authenticated user, or null. */
  user: User | null
  /** True while the initial GET /api/auth/me bootstrap is in flight. */
  loading: boolean
  login: (email: string, password: string) => Promise<User>
  register: (input: {
    email: string
    password: string
    name: string
    phone?: string
  }) => Promise<User>
  logout: () => Promise<void>
  updateUser: (user: User) => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)

  // Bootstrap the session from the httpOnly cookie.
  useEffect(() => {
    let cancelled = false
    authService
      .fetchMe()
      .then(({ user }) => {
        if (!cancelled) setUser(user)
      })
      .catch(() => {
        // 401 (not logged in) or a failed bootstrap → stay anonymous.
        if (!cancelled) setUser(null)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Any unexpected 401 anywhere in the app clears the session.
  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null))
    return () => setUnauthorizedHandler(null)
  }, [])

  const login = useCallback(async (email: string, password: string): Promise<User> => {
    const { user: authenticated } = await authService.login({ email, password })
    setUser(authenticated)
    return authenticated
  }, [])

  const register = useCallback(
    async (input: {
      email: string
      password: string
      name: string
      phone?: string
    }): Promise<User> => {
      const { user: created } = await authService.register(input)
      setUser(created)
      return created
    },
    [],
  )

  const logout = useCallback(async (): Promise<void> => {
    try {
      await authService.logout()
    } finally {
      setUser(null)
    }
  }, [])

  const updateUser = useCallback((next: User) => setUser(next), [])

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, login, register, logout, updateUser }),
    [user, loading, login, register, logout, updateUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within an AuthProvider')
  return context
}
