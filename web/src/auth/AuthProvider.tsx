import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ApiError, observeApiErrors, setAccessToken } from '@/api/client'
import { authApi } from '@/api/endpoints/extended/phase-one'
import { SessionContext } from './session-context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const cache = useQueryClient()
  const [signedIn, setSignedIn] = useState(false)
  const [sessionError, setSessionError] = useState<ApiError | null>(null)
  const [maintenance, setMaintenance] = useState<{ error: ApiError; until: number } | null>(null)
  const expiresAt = useRef(0)

  const clear = useCallback((error: ApiError | null) => {
    setAccessToken(null)
    expiresAt.current = 0
    void cache.cancelQueries()
    cache.clear()
    setSessionError(error)
    setSignedIn(false)
  }, [cache])

  useEffect(() => observeApiErrors((error, hasSession) => {
    if (error.status === 401 && hasSession) clear(error)
    if (error.status === 503 && error.code === 'BACKUP_IN_PROGRESS') {
      setMaintenance({ error, until: Date.now() + (error.retryAfter ?? 60) * 1000 })
    }
  }), [clear])

  useEffect(() => {
    if (!maintenance) return
    const timer = window.setTimeout(() => setMaintenance(null), Math.max(0, maintenance.until - Date.now()))
    return () => window.clearTimeout(timer)
  }, [maintenance])

  useEffect(() => {
    if (!signedIn) return
    const timer = window.setTimeout(() => clear(new ApiError(401, 'AUTH_INVALID', 'Phiên đã hết hạn.')),
      Math.max(0, expiresAt.current - Date.now()))
    return () => window.clearTimeout(timer)
  }, [signedIn, clear])

  async function login(username: string, password: string) {
    if (maintenance && maintenance.until > Date.now()) throw maintenance.error
    const response = await authApi.login(username, password)
    cache.clear()
    expiresAt.current = response.expires_at * 1000
    setAccessToken(response.token)
    setSessionError(null)
    setSignedIn(true)
  }

  async function logout() {
    try {
      await authApi.logout()
    } catch (error) {
      if (!(error instanceof ApiError)) throw error
    } finally {
      clear(null)
    }
  }

  return (
    <SessionContext.Provider value={{
      signedIn, sessionError, maintenance: maintenance?.error ?? null,
      maintenanceUntil: maintenance?.until ?? 0, login, logout,
    }}>
      {children}
    </SessionContext.Provider>
  )
}
