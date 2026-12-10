import { createClient, type SupabaseClient } from '@supabase/supabase-js'

let client: SupabaseClient | null = null

const missingMessage = (missing: string[]) =>
  `Supabase client configuration is missing: ${missing.join(', ')}. ` +
  'Set these in your local .env file (see .env.example) as VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY, ' +
  'then restart the dev/build process.'

/**
 * Returns the singleton browser Supabase client.
 * Uses the SDK's standard session persistence and token auto-refresh.
 * Throws a clear, actionable error when required public env vars are missing.
 */
export const getSupabaseClient = (): SupabaseClient => {
  if (client) return client
  const metaEnv = (import.meta as { env?: Record<string, string | undefined> }).env
  const procEnv = typeof process !== 'undefined' ? (process.env as Record<string, string | undefined>) : undefined
  const url = metaEnv?.VITE_SUPABASE_URL ?? procEnv?.VITE_SUPABASE_URL
  const anonKey = metaEnv?.VITE_SUPABASE_ANON_KEY ?? procEnv?.VITE_SUPABASE_ANON_KEY
  const missing: string[] = []
  if (!url || String(url).trim() === '') missing.push('VITE_SUPABASE_URL')
  if (!anonKey || String(anonKey).trim() === '') missing.push('VITE_SUPABASE_ANON_KEY')
  if (missing.length > 0) {
    throw new Error(missingMessage(missing))
  }
  client = createClient(String(url), String(anonKey), {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      // The app owns the auth callback lifecycle: `AuthCallback` →
      // `processAuthCallback` exchanges PKCE authorization codes explicitly
      // (and handles token-hash / implicit-style params itself). With
      // `flowType: 'pkce'` the Supabase client auto-detects and exchanges the
      // same authorization code during client initialization when
      // `detectSessionInUrl` is true, which consumes the single-use code and the
      // PKCE verifier before the explicit exchange runs. The explicit exchange
      // then fails with a missing/mismatched security verifier, breaking every
      // email-link / OAuth callback. Keep auto-detection off so the callback
      // processor is the single place that performs the (once-only) exchange.
      detectSessionInUrl: false,
      flowType: 'pkce',
    },
  })
  return client
}

/** Test-only: reset the singleton so configuration/clients can be swapped. */
export const _resetSupabaseClientForTests = (): void => {
  client = null
}

/** Test-only: inject a fake client. */
export const _setSupabaseClientForTests = (next: SupabaseClient | null): void => {
  client = next
}
