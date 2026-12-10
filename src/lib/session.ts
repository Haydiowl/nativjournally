import type { AuthChangeEvent, Session } from '@supabase/supabase-js'
import { getSupabaseClient } from './supabase/client'
import { clearRecoveryAuthorization } from './auth/recoveryAuthorization'

/**
 * Supabase-backed application session (B2).
 *
 * Supabase Auth is the single source of truth. This module exposes a small
 * external-store API for the existing gate/routing code without persisting
 * tokens in Zustand or creating a competing auth store.
 *
 * States:
 * - loading: initial session not yet resolved (no authenticated content shown)
 * - active: a verified Supabase session exists
 * - signedout: no session
 */
export type SessionState = 'loading' | 'active' | 'signedout'

let current: SessionState = 'loading'
let currentSession: Session | null = null
let currentUserId: string | null = null
const listeners = new Set<() => void>()

let initialized = false
let initGeneration = 0
let authSubscription: { unsubscribe: () => void } | null = null

const notify = () => { listeners.forEach(fn => fn()) }

const apply = (session: Session | null) => {
  // Recovery authorization is valid only while the verified recovery session
  // remains active in this tab. Any signed-out state clears it.
  if (!session) clearRecoveryAuthorization()
  const next: SessionState = session ? 'active' : 'signedout'
  const nextId = session?.user?.id ?? null
  if (current === next && currentSession === session && currentUserId === nextId) return
  currentSession = session
  currentUserId = nextId
  current = next
  notify()
}

/** Synchronous snapshot for useSyncExternalStore. */
export const getSession = (): SessionState => current

export const subscribeSession = (fn: () => void): (() => void) => {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

/** Current Supabase session (null while loading or signed out). */
export const getAuthSession = (): Session | null => currentSession

/** Authenticated user's Supabase ID, or null when not authenticated. */
export const getAuthUserId = (): string | null => currentUserId

/**
 * Initialize auth once: resolve the current session and subscribe to changes.
 * Safe to call from React StrictMode (idempotent; later effects re-subscribe
 * via cleanup/teardown). Stale async resolution cannot overwrite newer events.
 */
export const initAuth = (): (() => void) => {
  // Tear down any previous subscription (StrictMode remount or re-init).
  if (authSubscription) {
    authSubscription.unsubscribe()
    authSubscription = null
  }
  initialized = true
  const gen = ++initGeneration

  const supabase = getSupabaseClient()
  const { data } = supabase.auth.onAuthStateChange((_event: AuthChangeEvent, session) => {
    if (gen !== initGeneration) return
    apply(session ?? null)
  })
  authSubscription = data.subscription

  void supabase.auth.getSession().then(({ data: { session } }) => {
    // Only apply if no auth event has advanced this generation's state in a
    // conflicting way is hard to detect perfectly; we guard by generation and
    // only apply when still in the initial loading state for this run.
    if (gen !== initGeneration) return
    if (current === 'loading') apply(session ?? null)
  }).catch(() => {
    if (gen !== initGeneration) return
    if (current === 'loading') apply(null)
  })

  return () => {
    if (gen !== initGeneration) return
    if (authSubscription) {
      authSubscription.unsubscribe()
      authSubscription = null
    }
  }
}

/** True once initAuth has been invoked at least once. */
export const isAuthInitialized = (): boolean => initialized

/**
 * Sign out via Supabase. Returns true only when sign-out succeeded.
 * Never reports success on failure.
 */
export const signOut = async (): Promise<boolean> => {
  try {
    const supabase = getSupabaseClient()
    const { error } = await supabase.auth.signOut()
    if (error) return false
    // onAuthStateChange will apply signedout; apply eagerly for responsiveness.
    apply(null)
    return true
  } catch {
    return false
  }
}

/**
 * Local credential sign-in is implemented in B3. With Supabase as the source
 * of truth a session cannot be fabricated here.
 */
export const signIn = (): boolean => false

/** Test-only reset (does not touch Supabase client singleton). */
export const _resetSessionForTests = (): void => {
  if (authSubscription) {
    authSubscription.unsubscribe()
    authSubscription = null
  }
  initialized = false
  initGeneration += 1
  current = 'loading'
  currentSession = null
  currentUserId = null
}
