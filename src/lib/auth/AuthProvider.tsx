import React, { useEffect } from 'react'
import { initAuth } from '../session'
import { initIdentity } from './profile'
import { initStorageIsolation } from '../../store/useTradeStore'

/**
 * Mount once near the app root to initialize Supabase auth state and subscribe
 * to auth/session, identity, and local storage-isolation changes.
 * StrictMode-safe: effect cleanup tears down subscriptions without creating duplicates.
 */
export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  useEffect(() => {
    const cleanupStorage = initStorageIsolation()
    const cleanupIdentity = initIdentity()
    const cleanupAuth = initAuth()
    return () => {
      cleanupAuth()
      cleanupIdentity()
      cleanupStorage()
    }
  }, [])
  return <>{children}</>
}
