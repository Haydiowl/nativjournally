import { getSupabaseClient } from '../supabase/client'

export const STAGING_PROJECT_REF = 'pfpjgfxzqfwncnagxctx'
export const FORBIDDEN_PRODUCTION_PROJECT_REF = 'kgcxwhgbefpxrutfjieg'

export class SyncGuardError extends Error {
  code: 'UNSAFE_TARGET' | 'MISSING_CONFIG' | 'FORBIDDEN_TARGET'
  constructor(code: SyncGuardError['code'], message: string) {
    super(message)
    this.name = 'SyncGuardError'
    this.code = code
  }
}

const projectRefFromUrl = (url: string): string | null => {
  try {
    const u = new URL(url)
    // https://<ref>.supabase.co
    const host = u.hostname.toLowerCase()
    const m = host.match(/^([a-z0-9]{20})\.supabase\.co$/)
    return m?.[1] ?? null
  } catch {
    return null
  }
}

export const getSupabaseProjectRef = (): string | null => {
  const metaEnv = (import.meta as { env?: Record<string, string | undefined> }).env
  const procEnv = typeof process !== 'undefined' ? (process.env as Record<string, string | undefined>) : undefined
  const url = metaEnv?.VITE_SUPABASE_URL ?? procEnv?.VITE_SUPABASE_URL
  if (!url || String(url).trim() === '') return null
  return projectRefFromUrl(String(url))
}

export const assertStagingWriteTarget = (expectedRef = STAGING_PROJECT_REF): void => {
  const ref = getSupabaseProjectRef()
  if (!ref) throw new SyncGuardError('MISSING_CONFIG', 'Supabase URL is missing or invalid; cannot verify staging target.')
  if (ref === FORBIDDEN_PRODUCTION_PROJECT_REF) {
    throw new SyncGuardError('FORBIDDEN_TARGET', 'Production Supabase target is forbidden for this operation.')
  }
  if (ref !== expectedRef) {
    throw new SyncGuardError('UNSAFE_TARGET', `Supabase target ref mismatch. Expected staging ${expectedRef}.`)
  }
}

export const isStagingWriteTarget = (expectedRef = STAGING_PROJECT_REF): boolean => {
  try {
    assertStagingWriteTarget(expectedRef)
    return true
  } catch {
    return false
  }
}

/** Guarded client for staging-only remote writes. Throws before returning client if target is unsafe. */
export const getGuardedStagingClient = (expectedRef = STAGING_PROJECT_REF) => {
  assertStagingWriteTarget(expectedRef)
  return getSupabaseClient()
}
