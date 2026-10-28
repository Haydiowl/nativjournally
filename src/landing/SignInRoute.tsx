import React, { useSyncExternalStore } from 'react'
import { Navigate } from 'react-router-dom'
import SignIn from '../pages/SignIn'
import { getSession, subscribeSession } from '../lib/session'

/**
 * Public route for the existing sign-in screen.
 *
 * The app's SignIn page normally renders inside the signed-out gate (no
 * router). Exposing it at /signin gives the landing page nav a real
 * destination without changing the session flow: once the local session flag
 * flips back to active, this wrapper redirects into the app at /dashboard.
 * No new auth logic — SignIn itself is untouched.
 */
export const SignInRoute: React.FC = () => {
  const session = useSyncExternalStore(subscribeSession, getSession)
  if (session === 'active') return <Navigate to="/dashboard" replace />
  return <SignIn />
}
