import React, { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import FigmaAuthShell from '../components/auth/FigmaAuthShell'
import { getSupabaseClient } from '../lib/supabase/client'
import { getAuthSession, getSession, subscribeSession } from '../lib/session'
import { processAuthCallback } from '../lib/auth/callbackFlow'

export { safeNext } from '../lib/auth/callbackFlow'

/**
 * Phase D: Auth callback derived from Figma sign-in visual system (1478:2).
 * Logic preserved: PKCE code exchange, error parsing, recovery/next routing, session propagation wait.
 */
const AuthCallback: React.FC = () => {
  const navigate = useNavigate()
  const [error, setError] = useState<string | null>(null)
  const [processing, setProcessing] = useState(true)
  const ran = useRef(false)

  useEffect(() => {
    if (ran.current) return
    ran.current = true
    void processAuthCallback({
      navigate,
      getLocationHref: () => window.location.href,
      getSupabaseClient,
      getAuthSession,
      getSession,
      subscribeSession,
      setProcessing,
      setError,
    })
  }, [navigate])

  const fontUi = { fontFamily: '"Google Sans Flex", "Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif' } as const

  if (processing && !error) {
    return (
      <FigmaAuthShell>
        <div className="flex w-full flex-col" style={{ gap: 24 }}>
          <div className="flex w-full flex-col" style={{ gap: 12 }}>
            <h1 style={{ ...fontUi, margin: 0, fontWeight: 600, fontSize: 40, lineHeight: '41px', letterSpacing: 0, color: '#FFFFFF', textAlign: 'left' }}>Completing sign-in</h1>
            <p style={{ ...fontUi, margin: 0, fontWeight: 400, fontSize: 18, lineHeight: '22px', letterSpacing: 0, color: '#727272', textAlign: 'left' }}>Please wait a moment</p>
          </div>
          <p role="status" style={{ ...fontUi, margin: 0, fontSize: 14, lineHeight: '20px', color: '#727272' }}>Processing your secure link…</p>
        </div>
      </FigmaAuthShell>
    )
  }

  return (
    <FigmaAuthShell>
      <div className="flex w-full flex-col" style={{ gap: 24 }}>
        <div className="flex w-full flex-col" style={{ gap: 12 }}>
          <h1 style={{ ...fontUi, margin: 0, fontWeight: 600, fontSize: 40, lineHeight: '41px', letterSpacing: 0, color: '#FFFFFF', textAlign: 'left' }}>Authentication</h1>
          <p style={{ ...fontUi, margin: 0, fontWeight: 400, fontSize: 18, lineHeight: '22px', letterSpacing: 0, color: '#727272', textAlign: 'left' }}>{error ? 'Unable to continue' : 'Completed'}</p>
        </div>
        {error ? (
          <div className="flex w-full flex-col" style={{ gap: 16 }}>
            <div role="alert" style={{ ...fontUi, borderRadius: 12, border: '1px solid rgba(248, 113, 113, 0.3)', background: 'rgba(248, 113, 113, 0.08)', color: '#FCA5A5', fontSize: 14, lineHeight: '20px', padding: '12px 14px' }}>{error}</div>
            <div className="flex w-full flex-col" style={{ gap: 12 }}>
              <Link to="/signin" className="flex w-full items-center justify-center" style={{ ...fontUi, height: 48, borderRadius: 30, background: '#0088FF', border: 'none', padding: 10, gap: 10, textDecoration: 'none' }}>
                <span style={{ fontWeight: 500, fontSize: 16, lineHeight: '18px', color: '#FFFFFF' }}>Back to sign in</span>
              </Link>
              <Link to="/forgot-password" className="flex w-full items-center justify-center" style={{ ...fontUi, height: 48, borderRadius: 40, background: '#161616', border: '1px solid rgba(98, 98, 98, 0.15)', padding: '10px 16px', gap: 10, textDecoration: 'none' }}>
                <span style={{ fontWeight: 500, fontSize: 14, lineHeight: '18px', color: '#FFFFFF' }}>Request verification code</span>
              </Link>
            </div>
          </div>
        ) : (
          <p style={{ ...fontUi, margin: 0, fontSize: 14, lineHeight: '20px', color: '#727272' }}>Redirecting…</p>
        )}
      </div>
    </FigmaAuthShell>
  )
}

export default AuthCallback
