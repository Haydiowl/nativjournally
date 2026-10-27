import { useCallback, useEffect, useState } from 'react'
import { fetchAdminOverview, AdminApiError } from '../lib/admin/api'
import {
  resolveAdminRange,
  type AdminRange,
  type AdminRangePreset,
  type AdminCustomRange,
} from '../lib/admin/range'
import type { AdminOverviewData } from '../lib/admin/types'
import { useAdminStore } from '../store/adminStore'

export interface AdminOverviewState {
  status: 'loading' | 'error' | 'ready'
  data: AdminOverviewData | null
  error: string | null
  /** The resolved window the (or last) request was made for. */
  range: AdminRange | null
  /** True when a new range was selected while previous data was showing. */
  refreshing: boolean
}

/**
 * Loads /api/admin/overview for the current admin date range (PRD §5/§6).
 *
 * Flow:
 * 1. Resolves the store's range selection (preset or custom) through the
 *    shared, tested `resolveAdminRange`. Invalid custom input yields
 *    `rangeError` instead of a request.
 * 2. Fetches whenever the resolved window changes (or the user hits Retry);
 *    responses are keyed and stale ones dropped, so switching ranges
 *    mid-flight never renders mismatched data.
 * 3. A 401 flips the admin store into "signedout": the authorization
 *    decision is the server's, the shell only reacts to it.
 */
export const useAdminOverview = (): AdminOverviewState & {
  rangeError: string | null
  retry: () => void
} => {
  const filters = useAdminStore(s => s.filters)
  const setAuth = useAdminStore(s => s.setAuth)

  const [state, setState] = useState<AdminOverviewState>({
    status: 'loading',
    data: null,
    error: null,
    range: null,
    refreshing: false,
  })
  const [retryId, setRetryId] = useState(0)

  const selection: AdminRangePreset = filters.preset
  const custom: AdminCustomRange | null =
    selection === 'custom' ? { from: filters.customFrom, to: filters.customTo } : null
  const resolved = resolveAdminRange(selection, custom)
  const range = resolved.ok && resolved.range ? resolved.range : null
  const key = range ? `${range.fromMs}-${range.toMs}` : null

  useEffect(() => {
    if (!range || !key) return
    setState((prev) => ({
      status: 'loading',
      data: prev.data,
      error: null,
      range,
      refreshing: prev.status === 'ready' && prev.range != null && `${prev.range.fromMs}-${prev.range.toMs}` !== key,
    }))
    let cancelled = false
    fetchAdminOverview(range)
      .then((data) => {
        if (cancelled) return
        setState({ status: 'ready', data, error: null, range, refreshing: false })
      })
      .catch((e) => {
        if (cancelled) return
        if (e instanceof AdminApiError && e.status === 401) {
          // The server just revoked this session (expiry or revocation).
          // React to the server's decision immediately.
          setAuth('signedout')
          return
        }
        setState({
          status: 'error',
          data: null,
          error: e instanceof AdminApiError
            ? e.message
            : 'An unexpected error occurred while loading admin data.',
          range,
          refreshing: false,
        })
      })
    return () => { cancelled = true }
  }, [key, retryId, setAuth]) // eslint-disable-line react-hooks/exhaustive-deps

  const retry = useCallback(() => { setRetryId(id => id + 1) }, [])

  return {
    status: key ? state.status : 'ready',
    rangeError: resolved.error,
    data: state.data,
    error: state.error,
    range: state.range,
    refreshing: state.refreshing,
    retry,
  }
}
