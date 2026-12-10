import React, { useSyncExternalStore } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import SignIn from '../pages/SignIn'
import { getSession, subscribeSession } from '../lib/session'
import { getIntendedDestination } from '../lib/auth/redirects'

export { getIntendedDestination }

/** Sign-in route. Active sessions redirect to intended destination/dashboard. */
export const SignInRoute: React.FC = () => {
  const location = useLocation()
  const session = useSyncExternalStore(subscribeSession, getSession)
  if (session === 'loading') return null
  if (session === 'active') return <Navigate to={getIntendedDestination(location)} replace />
  return <SignIn />
}

/** Redirect authenticated users away from sign-in/sign-up pages. */
export const RedirectIfAuthenticated: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation()
  const session = useSyncExternalStore(subscribeSession, getSession)
  if (session === 'loading') return null
  if (session === 'active') return <Navigate to={getIntendedDestination(location)} replace />
  return <>{children}</>
}

/** Capture intended path and send signed-out users to sign-in. */
export const NavigateToSignIn: React.FC = () => {
  const location = useLocation()
  return <Navigate to="/signin" replace state={{ from: location }} />
}
