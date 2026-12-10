/**
 * Shared user-JWT verification for Monovise Supabase Edge Functions.
 *
 * Mirrors the server-side contract in `server-auth/verifyJwt.mjs` so edge
 * functions can authorize the same way the Node server does:
 * - ES256 (current key) verified via Supabase JWKS.
 * - HS256 (legacy key) verified via Supabase Auth user introspection.
 * - Shared claims enforced: subject, issuer, audience (`authenticated`), expiry.
 */
import { createRemoteJWKSet, decodeJwt, decodeProtectedHeader, jwtVerify } from 'https://esm.sh/jose@5'

const DEFAULT_ISSUER_SUFFIX = '/auth/v1'
const EXPECTED_AUDIENCE = 'authenticated'
const CLOCK_TOLERANCE_SEC = 60
const JWKS_COOLDOWN_MS = 30_000
const JWKS_CACHE_MAX_AGE_MS = 10 * 60_000

export const CURRENT_ES256_KID = '3fb2a794-6872-430e-8bb2-d428987de904'
export const LEGACY_HS256_KID = '90b8d2da-8f44-4105-968c-084fb1e09f88'

export class AuthError extends Error {
  code: string
  status: number
  constructor(code: string, message: string, status = 401) {
    super(message)
    this.name = 'AuthError'
    this.code = code
    this.status = status
  }
}

type JwksConfig = {
  supabaseUrl: string
  jwksUrl: string
  anonKey: string
  issuer: string
  currentKid: string
  legacyKid: string
}

const getConfig = (opts: { supabaseUrl?: string; jwksUrl?: string; anonKey?: string; issuer?: string; currentKid?: string; legacyKid?: string } = {}) => {
  const supabaseUrl = (opts.supabaseUrl || Deno.env.get('SUPABASE_URL') || '').replace(/\/$/, '')
  const jwksUrl = opts.jwksUrl || Deno.env.get('SUPABASE_JWKS_URL') || (supabaseUrl ? `${supabaseUrl}/auth/v1/.well-known/jwks.json` : '')
  const anonKey = opts.anonKey || Deno.env.get('SUPABASE_ANON_KEY') || ''
  if (!supabaseUrl || !jwksUrl || !anonKey) {
    throw new AuthError('MISSING_AUTH_CONFIG', 'User authentication is not configured on the server.', 500)
  }
  return {
    supabaseUrl,
    jwksUrl,
    anonKey,
    issuer: opts.issuer || `${supabaseUrl}${DEFAULT_ISSUER_SUFFIX}`,
    currentKid: opts.currentKid || CURRENT_ES256_KID,
    legacyKid: opts.legacyKid || LEGACY_HS256_KID,
  }
}

let cachedJwks: ReturnType<typeof createRemoteJWKSet> | null = null
let cachedJwksUrl = ''

const getJwks = (jwksUrl: string) => {
  if (!cachedJwks || cachedJwksUrl !== jwksUrl) {
    cachedJwks = createRemoteJWKSet(new URL(jwksUrl), { cooldownDuration: JWKS_COOLDOWN_MS, cacheMaxAge: JWKS_CACHE_MAX_AGE_MS })
    cachedJwksUrl = jwksUrl
  }
  return cachedJwks
}

const validateCommonClaims = (payload: Record<string, unknown> | null, issuer: string) => {
  if (!payload || typeof payload !== 'object') throw new AuthError('INVALID_TOKEN', 'Invalid token.')
  const sub = payload.sub
  if (typeof sub !== 'string' || sub.length === 0) throw new AuthError('INVALID_TOKEN', 'Token subject is missing.')
  if (payload.iss !== issuer) throw new AuthError('INVALID_TOKEN', 'Invalid token issuer.')
  const aud = payload.aud
  const audOk = aud === EXPECTED_AUDIENCE || (Array.isArray(aud) && aud.includes(EXPECTED_AUDIENCE))
  if (!audOk) throw new AuthError('INVALID_TOKEN', 'Invalid token audience.')
  const now = Math.floor(Date.now() / 1000)
  if (typeof payload.exp !== 'number' || payload.exp <= now - CLOCK_TOLERANCE_SEC) {
    throw new AuthError('TOKEN_EXPIRED', 'Session expired. Sign in again.')
  }
  if (typeof payload.nbf === 'number' && payload.nbf > now + CLOCK_TOLERANCE_SEC) {
    throw new AuthError('INVALID_TOKEN', 'Token is not yet valid.')
  }
  return { sub: sub as string }
}

const verifyWithSupabaseUser = async (token: string, payloadSub: string, cfg: ReturnType<typeof getConfig>) => {
  const res = await fetch(`${cfg.supabaseUrl}/auth/v1/user`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}`, apikey: cfg.anonKey },
  })
  if (!res.ok) throw new AuthError('INVALID_TOKEN', 'Invalid or expired session.')
  const data = await res.json().catch(() => null)
  const id = data && typeof data === 'object' && typeof (data as Record<string, unknown>).id === 'string' ? (data as Record<string, unknown>).id : null
  if (!id || id !== payloadSub) throw new AuthError('INVALID_TOKEN', 'Token subject mismatch.')
  return { userId: id, alg: 'HS256', kid: cfg.legacyKid, legacy: true }
}

export const verifyUserToken = async (token: string, opts: { supabaseUrl?: string; jwksUrl?: string; anonKey?: string; issuer?: string; currentKid?: string; legacyKid?: string } = {}) => {
  if (typeof token !== 'string' || token.length === 0) throw new AuthError('UNAUTHENTICATED', 'Authentication required.')
  const cfg = getConfig(opts)
  let header: { alg?: string; kid?: string } | null = null
  let payload: Record<string, unknown> | null = null
  try {
    header = await decodeProtectedHeader(token)
    payload = await decodeJwt(token)
  } catch {
    throw new AuthError('INVALID_TOKEN', 'Malformed token.')
  }
  const alg = header?.alg
  const kid = header?.kid
  const { sub } = validateCommonClaims(payload, cfg.issuer)

  if (alg === 'ES256' && kid === cfg.currentKid) {
    try {
      const jwks = getJwks(cfg.jwksUrl)
      const verified = await jwtVerify(token, jwks, { algorithms: ['ES256'], issuer: cfg.issuer, audience: EXPECTED_AUDIENCE, clockTolerance: CLOCK_TOLERANCE_SEC })
      const vsub = typeof verified.payload.sub === 'string' ? verified.payload.sub : null
      if (!vsub) throw new AuthError('INVALID_TOKEN', 'Token subject is missing.')
      return { userId: vsub, alg: 'ES256', kid: cfg.currentKid, legacy: false }
    } catch (e) {
      if (e instanceof AuthError) throw e
      const err = e as { code?: string }
      if (err?.code === 'ERR_JWT_EXPIRED') throw new AuthError('TOKEN_EXPIRED', 'Session expired. Sign in again.')
      throw new AuthError('INVALID_TOKEN', 'Invalid token.')
    }
  }

  if (alg === 'HS256' && kid === cfg.legacyKid) {
    return await verifyWithSupabaseUser(token, sub, cfg)
  }

  throw new AuthError('UNSUPPORTED_ALGORITHM', 'Unsupported token signing configuration.')
}

export const extractBearerToken = (req: Request): string | null => {
  const h = req.headers.get('authorization')
  if (!h) return null
  const m = /^Bearer\s+(.+)$/i.exec(h.trim())
  return m ? m[1] : null
}
