export interface SecurityState {
  passwordHash: string | null
  passwordUpdatedAt: string | null
  sessionStartedAt: string
}

const SECURITY_KEY = 'nativjournal:security'

const loadSecurity = (): SecurityState => {
  const fallback: SecurityState = {
    passwordHash: null,
    passwordUpdatedAt: null,
    sessionStartedAt: new Date().toISOString(),
  }
  try {
    const raw = localStorage.getItem(SECURITY_KEY)
    if (!raw) {
      persistSecurity(fallback)
      return fallback
    }
    const parsed = JSON.parse(raw) as Partial<SecurityState>
    // A fresh browser profile keeps its own session start.
    return { ...fallback, ...parsed, sessionStartedAt: fallback.sessionStartedAt };
  } catch {
    return fallback
  }
}

const persistSecurity = (state: SecurityState): void => {
  try {
    localStorage.setItem(
      SECURITY_KEY,
      JSON.stringify({ passwordHash: state.passwordHash, passwordUpdatedAt: state.passwordUpdatedAt })
    )
  } catch {
    // Storage unavailable — security state simply won't persist.
  }
}

const sha256 = async (text: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`nativjournal:${text}`))
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}

let cached: SecurityState | null = null

export const getSecurity = (): SecurityState => {
  if (!cached) cached = loadSecurity()
  return cached
}

export const hasPassword = (): boolean => getSecurity().passwordHash !== null

export const verifyPassword = async (password: string): Promise<boolean> =>
  (await sha256(password)) === getSecurity().passwordHash

export const setPassword = async (password: string): Promise<void> => {
  const state = getSecurity()
  state.passwordHash = await sha256(password)
  state.passwordUpdatedAt = new Date().toISOString()
  persistSecurity(state)
}

const BROWSERS: [RegExp, string][] = [
  [/edg/i, 'Edge'],
  [/chrome/i, 'Chrome'],
  [/firefox/i, 'Firefox'],
  [/safari/i, 'Safari'],
]

const SYSTEMS: [RegExp, string][] = [
  [/macintosh|mac os/i, 'macOS'],
  [/windows/i, 'Windows'],
  [/android/i, 'Android'],
  [/iphone|ipad/i, 'iOS'],
  [/linux/i, 'Linux'],
]

export const describeSession = (userAgent = navigator.userAgent): { browser: string; os: string } => {
  const browser = BROWSERS.find(([re]) => re.test(userAgent))?.[1] ?? 'Browser'
  const os = SYSTEMS.find(([re]) => re.test(userAgent))?.[1] ?? 'Unknown OS'
  return { browser, os }
}
