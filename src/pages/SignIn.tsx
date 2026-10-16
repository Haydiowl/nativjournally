import React from 'react'
import { signIn } from '../lib/session'
import { useToast } from '../components/ui/Toast'

/**
 * Unauthenticated screen shown after Sign out. Signing back in restores the
 * local session; no trading data is read, written, or deleted here.
 */
const SignIn: React.FC = () => {
  const toast = useToast()
  return (
    <div className="flex min-h-screen items-center justify-center bg-panel px-4">
      <div className="w-full max-w-sm rounded-xl border border-line bg-elevated p-8 text-center shadow-sm">
        <span
          className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-primary-600 text-lg font-bold text-white"
          aria-hidden="true"
        >
          N
        </span>
        <h1 className="mt-4 text-xl font-bold text-gray-900">nativJournal</h1>
        <p className="mt-1 text-sm text-gray-500">Trading Journal</p>
        <p className="mt-6 text-sm text-gray-600">
          You&rsquo;re signed out of this local session. Your trades, portfolios,
          goals, and journals stay saved in this browser.
        </p>
        <button
          type="button"
          onClick={() => {
            if (!signIn()) {
              toast.addToast({
                title: 'Sign in failed',
                description: 'Your session could not be restored. Please try again.',
                variant: 'error',
              })
            }
          }}
          aria-label="Sign in"
          className="mt-6 w-full rounded-lg bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
        >
          Sign in
        </button>
      </div>
    </div>
  )
}

export default SignIn
