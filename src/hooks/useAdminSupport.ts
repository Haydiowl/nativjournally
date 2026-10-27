import { useCallback, useEffect, useState } from 'react'
import { fetchAdminSupport, AdminApiError } from '../lib/admin/api'
import type { AdminSupportData } from '../lib/admin/types'
import { useAdminStore } from '../store/adminStore'

export interface AdminSupportState {
  status: 'loading' | 'error' | 'ready'
  data: AdminSupportData | null
  error: string | null
}

/**
 * Loads /api/admin/support (Phase 5 §2). Not date-windowed by design: a
 * support record is a mutable case file, not an analytics slice — the page
 * is about the current state of every case.
 */
export const useAdminSupport = (): AdminSupportState & { retry: () => void } => {
  const setAuth = useAdminStore(s => s.setAuth)
  const [state, setState] = useState<AdminSupportState>({ status: 'loading', data: null, error: null })
  const [retryId, setRetryId] = useState(0)

  useEffect(() => {
    let cancelled = false
    setState(prev => ({ ...prev, status: 'loading', error: null }))
    fetchAdminSupport()
      .then((data) => {
        if (!cancelled) setState({ status: 'ready', data, error: null })
      })
      .catch((e) => {
        if (cancelled) return
        if (e instanceof AdminApiError && e.status === 401) {
          setAuth('signedout')
          return
        }
        setState({
          status: 'error',
          data: null,
          error: e instanceof AdminApiError ? e.message : 'An unexpected error occurred while loading support records.',
        })
      })
    return () => { cancelled = true }
  }, [retryId, setAuth])

  const retry = useCallback(() => { setRetryId(id => id + 1) }, [])
  return { ...state, retry }
}
