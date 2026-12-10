const isAuthPage = (path: string) =>
  path.startsWith('/signin') || path.startsWith('/signup') || path.startsWith('/forgot-password') ||
  path.startsWith('/reset-password') || path.startsWith('/verify-email') || path.startsWith('/auth/callback')

export const getIntendedDestination = (location: { pathname?: string; search?: string; state?: any }): string => {
  const from = location.state?.from
  const fromPath = typeof from === 'string' ? from : from?.pathname
  const params = new URLSearchParams(location.search || '')
  const q = params.get('redirect')
  const target = typeof fromPath === 'string' && fromPath.startsWith('/') ? fromPath : (q && q.startsWith('/') ? q : '/dashboard')
  return isAuthPage(target) ? '/dashboard' : target
}
