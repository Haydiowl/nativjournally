import React from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ChevronRight, Sun, Moon, PanelLeft } from 'lucide-react'
import { useAdminStore } from '../../store/adminStore'
import { useTheme } from '../../hooks/useTheme'
import IconButton from '../ui/IconButton'

const SECTION_LABELS: Record<string, string> = {
  '/admin': 'Overview',
  '/admin/users': 'Users',
  '/admin/analytics': 'Analytics',
  '/admin/subscriptions': 'Subscriptions',
  '/admin/usage': 'Product Usage',
  '/admin/support': 'Support & Feedback',
  '/admin/notifications': 'Notifications',
  '/admin/security': 'Security & Audit Logs',
  '/admin/settings': 'Settings',
}

/**
 * Admin top bar — mirrors the main Header's structure (breadcrumb, collapse
 * control, theme toggle) while staying clearly scoped to the admin console.
 */
const AdminHeader: React.FC = () => {
  const location = useLocation()
  const { sidebarCollapsed, setSidebarCollapsed, setMobileMenuOpen } = useAdminStore()
  const { theme, toggleTheme } = useTheme()

  const sectionLabel = SECTION_LABELS[location.pathname] ?? 'Overview'

  return (
    <header className="flex h-16 items-center justify-between gap-3 border-b border-gray-200 bg-panel px-4 lg:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <IconButton
          variant="ghost"
          size="sm"
          className="shrink-0 lg:hidden"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Open admin menu"
        >
          <PanelLeft className="h-5 w-5" />
        </IconButton>

        <IconButton
          variant="ghost"
          size="sm"
          className="hidden shrink-0 lg:inline-flex"
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          aria-label={sidebarCollapsed ? 'Expand admin sidebar' : 'Collapse admin sidebar'}
          title={sidebarCollapsed ? 'Expand admin sidebar' : 'Collapse admin sidebar'}
        >
          <PanelLeft className="h-[18px] w-[18px]" strokeWidth={1.75} />
        </IconButton>

        <nav aria-label="Admin breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
          <Link
            to="/dashboard"
            onClick={() => setMobileMenuOpen(false)}
            className="shrink-0 rounded text-gray-500 transition-colors hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            title="Back to the trading app"
          >
            Trading app
          </Link>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-gray-500" aria-hidden="true" />
          <Link
            to="/admin"
            onClick={() => setMobileMenuOpen(false)}
            className={[
              'shrink-0 rounded transition-colors hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
              location.pathname === '/admin' ? 'font-medium text-primary-400' : 'text-gray-500',
            ].join(' ')}
          >
            Admin
          </Link>
          {location.pathname !== '/admin' && (
            <>
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-gray-500" aria-hidden="true" />
              <span className="truncate font-medium text-primary-400">{sectionLabel}</span>
            </>
          )}
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <IconButton
          variant="ghost"
          size="sm"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </IconButton>
      </div>
    </header>
  )
}

export default AdminHeader
