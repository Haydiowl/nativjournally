import { useCallback, useEffect, useState } from 'react'
import { fetchAdminAnnouncements, AdminApiError } from '../lib/admin/api'
import type { AdminAnnouncementsData } from '../lib/admin/types'
import { useAdminStore } from '../store/adminStore'

export interface AdminAnnouncementsState {
  status: 'loading' | 'error' | 'ready'
  data: AdminAnnouncementsData | null
  error: string | null
}

/** Loads /api/admin/announcements (Phase 5 §3) with the same 401 contract. */
export const useAdminAnnouncements = (): AdminAnnouncementsState & { retry: () => void } => {
  const setAuth = useAdminStore(s => s.setAuth)
  const [state, setState] = useState<AdminAnnouncementsState>({ status: 'loading', data: null, error: null })
  const [retryId, setRetryId] = useState(0)

  useEffect(() => {
    let cancelled = false
    setState(prev => ({ ...prev, status: 'loading', error: null }))
    fetchAdminAnnouncements()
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
          error: e instanceof AdminApiError ? e.message : 'An unexpected error occurred while loading announcements.',
        })
      })
    return () => { cancelled = true }
  }, [retryId, setAuth])

  const retry = useCallback(() => { setRetryId(id => id + 1) }, [])
  return { ...state, retry }
}
