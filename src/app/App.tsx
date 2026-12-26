import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import LoginPage from '@/features/auth/LoginPage'
import RegisterPage from '@/features/auth/RegisterPage'
import SsoCallbackPage from '@/features/auth/SsoCallbackPage'
import HomePage from '@/features/dashboard/HomePage'
import { Route, Routes } from 'react-router-dom'
import { clearToken, getToken } from '@/lib/api'
import { getSsoTokens, silentRefresh } from '@/lib/sso'

const PublicPolicyPage = lazy(() => import('@/features/policies/PublicPages').then((module) => ({ default: module.PublicPolicyPage })))
const PublicPostsPage = lazy(() => import('@/features/policies/PublicPages').then((module) => ({ default: module.PublicPostsPage })))

const REFRESH_FALLBACK_MS = 4 * 60 * 1000

function App() {
  const [token, setToken] = useState<string | null>(() => getSsoTokens()?.accessToken ?? getToken())

  // Silent token refresh keeps SSO sessions alive without a portal round-trip.
  useEffect(() => {
    let active = true
    let timer: number | undefined
    const schedule = (ms: number) => {
      if (!active) return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        void silentRefresh().then((next) => {
          if (active && next) setToken(next)
        }).catch(() => {
          // An unavailable refresh service does not end a valid session.
        }).finally(() => schedule(REFRESH_FALLBACK_MS))
      }, ms)
    }
    const tokens = getSsoTokens()
    if (tokens?.refreshToken) schedule(REFRESH_FALLBACK_MS)
    return () => { active = false; window.clearTimeout(timer) }
  }, [token])

  const handleLogin = useCallback((nextToken: string) => {
    setToken(nextToken)
  }, [])

  const handleSignOut = useCallback(() => {
    clearToken()
    setToken(null)
  }, [])

  if (readCallback()) {
    return <SsoCallbackPage onLogin={handleLogin} />
  }

  if (window.location.pathname === '/register') {
    return <RegisterPage />
  }

  // Shared links work with or without an account.
  if (window.location.pathname.startsWith('/p/')) {
    return (
      <Suspense fallback={null}>
        <Routes>
          <Route path="/p/policies/:link" element={<PublicPolicyPage />} />
          <Route path="/p/posts/:link" element={<PublicPostsPage />} />
        </Routes>
      </Suspense>
    )
  }

  if (!token) return <LoginPage onLogin={handleLogin} />
  return <HomePage token={token} onSignOut={handleSignOut} />
}

function readCallback(): { code: string; state: string } | null {
  const params = new URLSearchParams(window.location.search)
  const code = params.get('code')
  const state = params.get('state')
  if (code && state) return { code, state }
  // Launcher entry: /auth/callback?sso=launch — SsoCallbackPage starts the
  // authorize round-trip (which the IdP session cookie completes silently).
  if (window.location.pathname === '/auth/callback' && params.get('sso') === 'launch') {
    return { code: '', state: '' }
  }
  return null
}

export default App
