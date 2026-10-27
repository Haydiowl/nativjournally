import { create } from 'zustand'
import type { AdminRangePreset } from '../lib/admin/range'

/**
 * Admin panel state (Phase 1, PRD §2/§5).
 *
 * Deliberately isolated from `useTradeStore`: the admin console must never
 * interfere with the trading app's state, persistence, or shell filters.
 * The date-range preference persists under `nativjournal:adminDatePrefs`
 * (its own key — the main app's `nativjournal:shellDatePrefs` is untouched).
 *
 * `auth` is NEVER persisted: the server-side cookie is the only source of
 * truth and is re-verified on every load.
 */

export type AdminAuthState = 'checking' | 'signedout' | 'signedin' | 'serverunreachable'

export interface AdminDatePrefs {
  preset: AdminRangePreset
  customFrom: string
  customTo: string
}

const PREFS_KEY = 'nativjournal:adminDatePrefs'

const defaultPrefs: AdminDatePrefs = {
  preset: '30d',
  customFrom: '',
  customTo: '',
}

const loadPrefs = (): AdminDatePrefs => {
  try {
    const raw = localStorage.getItem(PREFS_KEY)
    if (!raw) return defaultPrefs
    const parsed = JSON.parse(raw) as Partial<AdminDatePrefs>
    const preset: AdminRangePreset =
      parsed.preset === '7d' || parsed.preset === '30d' || parsed.preset === '90d' || parsed.preset === 'custom'
        ? parsed.preset
        : '30d'
    return {
      preset,
      customFrom: typeof parsed.customFrom === 'string' ? parsed.customFrom : '',
      customTo: typeof parsed.customTo === 'string' ? parsed.customTo : '',
    }
  } catch {
    return defaultPrefs
  }
}

const persistPrefs = (prefs: AdminDatePrefs): void => {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
  } catch {
    // Storage unavailable — the preference simply won't persist.
  }
}

interface AdminStore {
  auth: AdminAuthState
  setAuth: (state: AdminAuthState) => void
  /** Bumped to re-run the session check (e.g. the Retry button). */
  checkId: number
  bumpCheck: () => void
  filters: AdminDatePrefs
  setPreset: (preset: AdminRangePreset) => void
  setCustom: (from: string, to: string) => void
  sidebarCollapsed: boolean
  setSidebarCollapsed: (v: boolean) => void
  mobileMenuOpen: boolean
  setMobileMenuOpen: (v: boolean) => void
  /** Page an unauthorized visitor wanted, restored after sign-in. */
  redirectPath: string | null
  setRedirectPath: (path: string | null) => void
}

export const useAdminStore = create<AdminStore>((set, get) => ({
  auth: 'checking',
  setAuth: (auth) => { set({ auth }) },
  checkId: 0,
  bumpCheck: () => { set((s) => ({ checkId: s.checkId + 1 })) },
  filters: loadPrefs(),
  setPreset: (preset) => {
    const filters = { ...get().filters, preset }
    persistPrefs(filters)
    set({ filters })
  },
  setCustom: (customFrom, customTo) => {
    const filters = { ...get().filters, customFrom, customTo }
    persistPrefs(filters)
    set({ filters })
  },
  sidebarCollapsed: false,
  setSidebarCollapsed: (sidebarCollapsed) => { set({ sidebarCollapsed }) },
  mobileMenuOpen: false,
  setMobileMenuOpen: (mobileMenuOpen) => { set({ mobileMenuOpen }) },
  redirectPath: null,
  setRedirectPath: (redirectPath) => { set({ redirectPath }) },
}))
