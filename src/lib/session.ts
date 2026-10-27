/**
 * Minimal local session flag for the sign-out flow.
 *
 * This build has no backend auth; "signing out" ends the local demo session so
 * the app shell and every protected route become inaccessible until the user
 * signs back in. Trading data, portfolios, goals, journals, and settings are
 * never touched by this module.
 *
 * Absent key = signed in (preserves existing behaviour for current users).
 */
const KEY = 'nativjournal:session'

export type SessionState = 'active' | 'signedout'

const read = (): SessionState =>
  localStorage.getItem(KEY) === 'signedout' ? 'signedout' : 'active'

let current: SessionState = read()
const listeners = new Set<() => void>()

export const getSession = (): SessionState => current

export const subscribeSession = (fn: () => void): (() => void) => {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

export const setSession = (state: SessionState): boolean => {
  try {
    localStorage.setItem(KEY, state)
  } catch {
    // Storage unavailable (e.g. private mode): do NOT flip the in-memory
    // session, so a failed sign-out never falsely reports success.
    return false
  }
  if (current !== state) {
    current = state
    listeners.forEach(fn => fn())
  }
  return true
}

export const signOut = (): boolean => setSession('signedout')

export const signIn = (): boolean => setSession('active')
