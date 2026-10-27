import { useEffect } from 'react'
import { useAdminStore } from '../store/adminStore'
import { fetchAdminSession, AdminApiError } from '../lib/admin/api'

/**
 * Single owner of the admin session check (PRD Phase 1 §2).
 *
 * Runs in AdminLayout on every mount and whenever the check is re-bumped:
 * the server cookie is the only trusted session and can silently expire, so
 * the check always hits the server — never a cached client flag.
 *
 * A 401 from the SESSION CHECK means "signed out" (expected and quiet).
 * A 401 from the DATA endpoints mid-session is handled by useAdminOverview,
 * which flips the same store flag and swaps in the sign-in screen.
 */
export const useAdminSessionCheck = (): void => {
  const setAuth = useAdminStore(s => s.setAuth)
  const checkId = useAdminStore(s => s.checkId)

  useEffect(() => {
    let cancelled = false
    setAuth('checking')
    fetchAdminSession()
      .then(info => { if (!cancelled) setAuth(info ? 'signedin' : 'signedout') })
      .catch((e) => {
        // Server unreachable is its own honest state, distinct from
        // "unauthorized": nothing about admin access can be inferred.
        if (!cancelled) setAuth(e instanceof AdminApiError && e.status === 401 ? 'signedout' : 'serverunreachable')
      })
    return () => { cancelled = true }
  }, [setAuth, checkId])
}
