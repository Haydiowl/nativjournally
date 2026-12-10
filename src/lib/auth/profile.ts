import type { Session, User } from '@supabase/supabase-js'
import { getSupabaseClient } from '../supabase/client'
import { getAuthSession, getSession, subscribeSession } from '../session'

export type AccountStatus = 'active' | 'suspended' | 'deleted'

export interface AuthenticatedProfileRow {
  id: string
  email: string | null
  display_name: string | null
  avatar_url: string | null
  role: string | null
  account_status: AccountStatus | null
  email_verified: boolean | null
  email_verified_at: string | null
}

export interface AuthenticatedIdentity {
  /** Authoritative user id from the active Supabase Auth session. */
  userId: string
  /** Canonical authenticated email from the active Supabase Auth session. */
  email: string | null
  displayName: string
  avatarUrl: string | null
  emailVerified: boolean
  accountStatus: AccountStatus | null
  /** Profile privilege role from `public.profiles` when available. Not a subscription plan. */
  profileRole: string | null
  /** True when the identity was resolved from an existing profile record. */
  hasProfile: boolean
  /** True when the profile record was missing but identity was derived from session. */
  profileMissing: boolean
}

export type IdentityErrorCode =
  | 'NO_SESSION'
  | 'PROFILE_FETCH_FAILED'
  | 'PROFILE_UPDATE_FAILED'
  | 'PROFILE_UPDATE_NOT_ALLOWED'
  | 'INVALID_DISPLAY_NAME'
  | 'INVALID_AVATAR_URL'
  | 'UNKNOWN'

export interface IdentityError {
  code: IdentityErrorCode
  message: string
}

export type IdentityStatus = 'loading' | 'signedout' | 'ready' | 'error'

export interface IdentityState {
  status: IdentityStatus
  identity: AuthenticatedIdentity | null
  error: IdentityError | null
  /** Session user id this state corresponds to, when applicable. */
  forUserId: string | null
}

export interface ProfileUpdateInput {
  display_name?: string
  avatar_url?: string | null
}

export interface ProfileUpdateResult {
  ok: boolean
  identity?: AuthenticatedIdentity
  error?: IdentityError
}

const INITIAL_STATE: IdentityState = {
  status: 'loading',
  identity: null,
  error: null,
  forUserId: null,
}

let state: IdentityState = { ...INITIAL_STATE }
const listeners = new Set<() => void>()
let initialized = false
let unsubscribeSession: (() => void) | null = null
let loadGeneration = 0
let lastHandledUserId: string | null = null

const notify = () => {
  listeners.forEach((fn) => fn())
}

const setState = (next: IdentityState) => {
  if (
    state.status === next.status &&
    state.identity === next.identity &&
    state.error === next.error &&
    state.forUserId === next.forUserId
  ) {
    return
  }
  state = next
  notify()
}

export const getIdentityState = (): IdentityState => state

export const subscribeIdentity = (fn: () => void): (() => void) => {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}

const trimToNull = (value: unknown): string | null => {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

const emailLocalPartFallback = (email: string | null): string | null => {
  if (!email) return null
  const at = email.indexOf('@')
  const local = at > 0 ? email.slice(0, at) : email
  const cleaned = local.replace(/[._+-]+/g, ' ').trim()
  return cleaned.length > 0 ? cleaned : null
}

const displayNameFromMetadata = (user: User): string | null => {
  const meta = (user as any)?.user_metadata ?? {}
  const candidates = [meta.display_name, meta.full_name, meta.name]
  for (const c of candidates) {
    const v = trimToNull(c)
    if (v) return v
  }
  return null
}

const isEmailVerifiedSession = (session: Session): boolean => {
  const u = session.user as any
  return Boolean(u?.email_confirmed_at || u?.confirmed_at)
}

export const deriveDisplayName = (args: {
  profileDisplayName: string | null | undefined
  session: Session
}): string => {
  const profileName = trimToNull(args.profileDisplayName)
  if (profileName) return profileName
  const metaName = displayNameFromMetadata(args.session.user)
  if (metaName) return metaName
  const emailName = emailLocalPartFallback(args.session.user.email ?? null)
  if (emailName) return emailName
  return 'User'
}

const normalizeAccountStatus = (value: unknown): AccountStatus | null => {
  if (value === 'active' || value === 'suspended' || value === 'deleted') return value
  return null
}

const safeError = (error: unknown, fallback: IdentityError): IdentityError => {
  if (!error || typeof error !== 'object') return fallback
  const msg = typeof (error as any).message === 'string' ? (error as any).message : fallback.message
  // Avoid leaking tokens or sensitive internals; keep message concise.
  const sanitized = msg.replace(/bearer\s+[^\s]+/gi, 'Bearer [redacted]').slice(0, 240)
  return { code: fallback.code, message: sanitized || fallback.message }
}

export const mapProfileToIdentity = (args: {
  session: Session
  profile: AuthenticatedProfileRow | null
  profileMissing?: boolean
}): AuthenticatedIdentity => {
  const { session, profile } = args
  const sessionEmail = session.user.email ?? null
  return {
    userId: session.user.id,
    email: sessionEmail,
    displayName: deriveDisplayName({ profileDisplayName: profile?.display_name, session }),
    avatarUrl: trimToNull(profile?.avatar_url ?? null),
    emailVerified: isEmailVerifiedSession(session),
    accountStatus: normalizeAccountStatus(profile?.account_status),
    profileRole: trimToNull(profile?.role ?? null),
    hasProfile: Boolean(profile),
    profileMissing: Boolean(args.profileMissing || !profile),
  }
}

type ProfileQueryResult = { data: AuthenticatedProfileRow | null; error: any }

const fetchProfileRow = async (userId: string): Promise<ProfileQueryResult> => {
  const supabase = getSupabaseClient() as any
  const { data, error } = await supabase
    .from('profiles')
    .select('id,email,display_name,avatar_url,role,account_status,email_verified,email_verified_at')
    .eq('id', userId)
    .maybeSingle()
  return { data: (data as AuthenticatedProfileRow | null) ?? null, error: error ?? null }
}

export const resolveAuthenticatedIdentity = async (session: Session): Promise<
  | { ok: true; identity: AuthenticatedIdentity }
  | { ok: false; error: IdentityError; forUserId: string }
> => {
  const userId = session.user.id
  const { data, error } = await fetchProfileRow(userId)

  if (error) {
    return {
      ok: false,
      forUserId: userId,
      error: safeError(error, { code: 'PROFILE_FETCH_FAILED', message: 'Could not load your profile.' }),
    }
  }

  const identity = mapProfileToIdentity({
    session,
    profile: data,
    profileMissing: !data,
  })
  return { ok: true, identity }
}

const applySignedOut = () => {
  loadGeneration += 1
  lastHandledUserId = null
  setState({ status: 'signedout', identity: null, error: null, forUserId: null })
}

const applyLoading = () => {
  loadGeneration += 1
  lastHandledUserId = null
  setState({ status: 'loading', identity: null, error: null, forUserId: null })
}

const loadForSession = async (session: Session, force = false) => {
  const sessionState = getSession()
  if (sessionState !== 'active') return
  const userId = session.user.id
  if (!force && lastHandledUserId === userId && state.status === 'ready' && state.forUserId === userId) {
    return
  }
  const gen = ++loadGeneration
  lastHandledUserId = userId
  setState({ status: 'loading', identity: null, error: null, forUserId: userId })

  const result = await resolveAuthenticatedIdentity(session)
  if (gen !== loadGeneration) return
  const currentSession = getAuthSession()
  if (getSession() !== 'active' || !currentSession || currentSession.user.id !== userId) return

  if (result.ok) {
    setState({ status: 'ready', identity: result.identity, error: null, forUserId: userId })
  } else {
    const failure = result as { ok: false; error: IdentityError; forUserId: string }
    setState({ status: 'error', identity: null, error: failure.error, forUserId: userId })
  }
}

const handleSessionStateChange = () => {
  const sessionState = getSession()
  if (sessionState === 'loading') {
    // Preserve loading semantics; clear any stale resolved identity.
    applyLoading()
    return
  }
  if (sessionState === 'signedout') {
    applySignedOut()
    return
  }
  const session = getAuthSession()
  if (!session) {
    applySignedOut()
    return
  }
  void loadForSession(session, false)
}

/**
 * Initialize identity lifecycle by subscribing to the existing session store.
 * Does not create a Supabase auth listener. Safe to call multiple times.
 */
export const initIdentity = (): (() => void) => {
  // Tear down previous subscription to avoid duplicates (StrictMode/remount).
  if (unsubscribeSession) {
    unsubscribeSession()
    unsubscribeSession = null
  }
  initialized = true
  unsubscribeSession = subscribeSession(handleSessionStateChange)
  // React to current state immediately.
  handleSessionStateChange()
  return () => {
    if (unsubscribeSession) {
      unsubscribeSession()
      unsubscribeSession = null
    }
  }
}

export const isIdentityInitialized = (): boolean => initialized

/** Explicit refresh for the current authenticated session. */
export const refreshIdentity = async (): Promise<IdentityState> => {
  const session = getAuthSession()
  if (getSession() !== 'active' || !session) {
    applySignedOut()
    return state
  }
  await loadForSession(session, true)
  return state
}

const validateDisplayName = (value: unknown): { ok: true; value: string } | { ok: false; error: IdentityError } => {
  if (typeof value !== 'string') {
    return { ok: false, error: { code: 'INVALID_DISPLAY_NAME', message: 'Display name must be a string.' } }
  }
  const trimmed = value.trim()
  if (trimmed.length < 1 || trimmed.length > 80) {
    return { ok: false, error: { code: 'INVALID_DISPLAY_NAME', message: 'Display name must be between 1 and 80 characters.' } }
  }
  return { ok: true, value: trimmed }
}

const validateAvatarUrl = (value: unknown): { ok: true; value: string | null } | { ok: false; error: IdentityError } => {
  if (value === null || value === undefined || value === '') return { ok: true, value: null }
  if (typeof value !== 'string') {
    return { ok: false, error: { code: 'INVALID_AVATAR_URL', message: 'Avatar URL must be a string.' } }
  }
  const trimmed = value.trim()
  if (trimmed.length === 0) return { ok: true, value: null }
  if (trimmed.length > 2048) {
    return { ok: false, error: { code: 'INVALID_AVATAR_URL', message: 'Avatar URL is too long.' } }
  }
  try {
    const url = new URL(trimmed)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return { ok: false, error: { code: 'INVALID_AVATAR_URL', message: 'Avatar URL must use http or https.' } }
    }
  } catch {
    return { ok: false, error: { code: 'INVALID_AVATAR_URL', message: 'Avatar URL must be a valid URL.' } }
  }
  return { ok: true, value: trimmed }
}

/**
 * Updates only permitted profile presentation fields for the authenticated user.
 * Never sends protected columns. Requires an active verified session (RLS/can_write).
 */
export const updateAuthenticatedProfile = async (input: ProfileUpdateInput): Promise<ProfileUpdateResult> => {
  const session = getAuthSession()
  if (getSession() !== 'active' || !session) {
    return { ok: false, error: { code: 'NO_SESSION', message: 'Authentication required.' } }
  }

  const update: { display_name?: string; avatar_url?: string | null } = {}
  if (Object.prototype.hasOwnProperty.call(input, 'display_name')) {
    const v = validateDisplayName((input as any).display_name)
    if (v.ok) {
      update.display_name = v.value
    } else {
      return { ok: false, error: (v as { ok: false; error: IdentityError }).error }
    }
  }
  if (Object.prototype.hasOwnProperty.call(input, 'avatar_url')) {
    const v = validateAvatarUrl((input as any).avatar_url)
    if (v.ok) {
      update.avatar_url = v.value
    } else {
      return { ok: false, error: (v as { ok: false; error: IdentityError }).error }
    }
  }

  if (Object.keys(update).length === 0) {
    return { ok: false, error: { code: 'PROFILE_UPDATE_FAILED', message: 'No valid profile fields to update.' } }
  }

  // Fail clearly for unverified users before issuing a write that RLS will reject.
  if (!isEmailVerifiedSession(session)) {
    return {
      ok: false,
      error: { code: 'PROFILE_UPDATE_NOT_ALLOWED', message: 'Verify your email address before updating your profile.' },
    }
  }

  try {
    const supabase = getSupabaseClient() as any
    const { data, error } = await supabase
      .from('profiles')
      .update(update)
      .eq('id', session.user.id)
      .select('id,email,display_name,avatar_url,role,account_status,email_verified,email_verified_at')
      .maybeSingle()

    if (error) {
      const msg = typeof error.message === 'string' ? error.message : 'Profile update failed.'
      const lowered = msg.toLowerCase()
      const code: IdentityErrorCode =
        lowered.includes('permission') || lowered.includes('row-level security') || lowered.includes('rls') || lowered.includes('policy') || lowered.includes('not authorized')
          ? 'PROFILE_UPDATE_NOT_ALLOWED'
          : 'PROFILE_UPDATE_FAILED'
      return { ok: false, error: safeError(error, { code, message: msg || 'Profile update failed.' }) }
    }

    // If RLS/conditions prevented matching/updating, do not report success.
    if (!data) {
      // Re-fetch to distinguish missing row from blocked update; still never claim success.
      const current = await fetchProfileRow(session.user.id)
      if (current.error) {
        return { ok: false, error: safeError(current.error, { code: 'PROFILE_UPDATE_FAILED', message: 'Profile update could not be confirmed.' }) }
      }
      if (!current.data) {
        return { ok: false, error: { code: 'PROFILE_UPDATE_FAILED', message: 'Profile record was not found.' } }
      }
      // Row exists but update returned no data (unexpected) - treat as not confirmed.
      return { ok: false, error: { code: 'PROFILE_UPDATE_FAILED', message: 'Profile update could not be confirmed.' } }
    }

    const identity = mapProfileToIdentity({ session, profile: data as AuthenticatedProfileRow, profileMissing: false })
    // Update state only if still for the same authenticated user.
    if (getSession() === 'active' && getAuthSession()?.user?.id === session.user.id) {
      setState({ status: 'ready', identity, error: null, forUserId: session.user.id })
      lastHandledUserId = session.user.id
    }
    return { ok: true, identity }
  } catch (e) {
    return { ok: false, error: safeError(e, { code: 'PROFILE_UPDATE_FAILED', message: 'Profile update failed.' }) }
  }
}

/** Test-only reset. */
export const _resetIdentityForTests = (): void => {
  if (unsubscribeSession) {
    unsubscribeSession()
    unsubscribeSession = null
  }
  initialized = false
  loadGeneration += 1
  lastHandledUserId = null
  state = { ...INITIAL_STATE }
  listeners.clear()
}
