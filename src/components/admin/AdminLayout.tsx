import React from 'react'
import { Outlet } from 'react-router-dom'
import { RefreshCw } from 'lucide-react'
import AdminSidebar from './AdminSidebar'
import AdminHeader from './AdminHeader'
import AdminSignIn from '../../pages/admin/AdminSignIn'
import Button from '../ui/Button'
import { Spinner } from '../ui/Loading'
import { useAdminStore } from '../../store/adminStore'
import { useAdminSessionCheck } from '../../hooks/useAdminSession'

/**
 * Admin layout shell (PRD Phase 1 §2).
 *
 * Authorization model:
 * - The signed-out gate for the TRADING app (App.tsx on the localStorage
 *   demo-session flag) is untouched; admin lives in its own route branch.
 * - On every mount this layout re-verifies the admin session with the
 *   SERVER (`/api/admin/session`). The HttpOnly cookie is the credential;
 *   the client flag in adminStore is a render hint only — every admin data
 *   endpoint re-verifies the cookie server-side per request.
 * - `checking` keeps the screen blank of ALL admin structure (nav names are
 *   not revealed to anonymous visitors).
 * - `signedout` renders the bounded admin sign-in screen and nothing else.
 * - `serverunreachable` is honest about what actually happened instead of
 *   pretending access was denied, and offers a retry.
 */
const AdminLayout: React.FC = () => {
  const auth = useAdminStore(s => s.auth)
  const sidebarCollapsed = useAdminStore(s => s.sidebarCollapsed)
  const checkId = useAdminStore(s => s.checkId)
  const bumpCheck = useAdminStore(s => s.bumpCheck)

  useAdminSessionCheck()

  if (auth === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-panel" role="status" aria-label="Checking admin session">
        <Spinner size="lg" />
      </div>
    )
  }

  if (auth === 'serverunreachable') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-panel px-4">
        <div className="w-full max-w-sm rounded-xl border border-line bg-elevated p-8 text-center shadow-sm">
          <h1 className="text-xl font-bold text-gray-900">Monovise</h1>
          <p className="mt-1 text-sm text-gray-500">Admin Panel</p>
          <p className="mt-6 text-sm text-gray-600">
            The Monovise server could not be reached, so the admin session cannot be verified.
            Start the server (<code className="text-gray-700">node server.mjs</code>) and try again.
          </p>
          <Button
            key={checkId}
            variant="primary"
            size="md"
            className="mt-6 w-full"
            leftIcon={<RefreshCw className="h-4 w-4" />}
            onClick={bumpCheck}
          >
            Retry
          </Button>
        </div>
      </div>
    )
  }

  if (auth === 'signedout') {
    return <AdminSignIn />
  }

  return (
    <div className="flex h-screen overflow-hidden bg-panel">
      <AdminSidebar />
      <div
        className={[
          'flex flex-1 flex-col overflow-hidden transition-all duration-300',
          sidebarCollapsed ? 'lg:ml-[68px]' : 'lg:ml-60',
        ].join(' ')}
      >
        <AdminHeader />
        <main className="flex-1 overflow-y-auto">
          {/* Same single horizontal spacing system as the main app shell
              (Pages must NOT add their own horizontal padding). */}
          <div className="mx-auto w-full max-w-[1680px] px-4 py-4 sm:px-5 sm:py-5 lg:px-6">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}

export default AdminLayout
