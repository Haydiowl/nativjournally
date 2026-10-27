import { useCallback, useEffect, useState } from 'react'
import { fetchAdminBilling, AdminApiError } from '../lib/admin/api'
import {
  resolveAdminRange,
  type AdminRange,
  type AdminRangePreset,
  type AdminCustomRange,
} from '../lib/admin/range'
import type { AdminBillingData } from '../lib/admin/types'
import { useAdminStore } from '../store/adminStore'

export interface AdminBillingState {
  status: 'loading' | 'error' | 'ready'
  data: AdminBillingData | null
  error: string | null
  /** The resolved window the (or last) request was made for. */
  range: AdminRange | null
  /** True when a new range was selected while previous data was showing. */
  refreshing: boolean
}

/**
 * Loads /api/admin/billing for the current admin date range (Phase 3).
 * Same contract as `useAdminOverview`: one resolved window via the tested
 * range helpers, stale responses dropped, and a 401 flips the admin store
 * into "signedout" — the server's decision, never the client's.
 */
export const useAdminBilling = (): AdminBillingState & {
  rangeError: string | null
  retry: () => void
} => {
  const filters = useAdminStore(s => s.filters)
  const setAuth = useAdminStore(s => s.setAuth)

  const [state, setState] = useState<AdminBillingState>({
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
    fetchAdminBilling(range)
      .then((data) => {
        if (cancelled) return
        setState({ status: 'ready', data, error: null, range, refreshing: false })
      })
      .catch((e) => {
        if (cancelled) return
        if (is401Safe(e)) {
          setAuth('signedout')
          return
        }
        setState({
          status: 'error',
          data: null,
          error: e instanceof AdminApiError
            ? e.message
            : 'An unexpected error occurred while loading subscription data.',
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

const is401Safe = (e: unknown): boolean => e instanceof AdminApiError && e.status === 401
