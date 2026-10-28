import React, { useState, useRef, useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Bell, Menu, CheckCheck, Trash2, Sun, Moon, ChevronRight, PanelLeft } from 'lucide-react'
import { useTradeStore } from '../store/useTradeStore'
import IconButton from './ui/IconButton'
import { formatRelativeTime } from '../utils/formatTime'
import { useTheme } from '../hooks/useTheme'

const Header: React.FC = () => {
  const location = useLocation()
  const {
    notifications,
    sidebarCollapsed,
    setSidebarCollapsed,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
    setMobileMenuOpen,
  } = useTradeStore()
  const { theme, toggleTheme } = useTheme()
  const [showNotifications, setShowNotifications] = useState(false)
  const notifRef = useRef<HTMLDivElement>(null)

  const unreadCount = notifications.filter(n => !n.read).length

  // Breadcrumb label for the active route (reference top bar pattern).
  const PAGE_LABELS: Record<string, string> = {
    '/dashboard': 'Dashboard',
    '/journal': 'Journal',
    '/trade-logs': 'Trade Logs',
    '/calendar': 'Calendar',
    '/analytics': 'Trade Insights',
    '/goals': 'Goals',
    '/portfolio': 'Portfolio',
    '/alerts': 'Alerts',
    '/position-calculator': 'Position Calculator',
    '/settings': 'Settings',
    '/add-trade': 'Add Trade',
    '/log-trade': 'Log Trade',
  }
  const currentPageLabel = PAGE_LABELS[location.pathname] ?? 'Dashboard'
  // The application's canonical dashboard route.
  const DASHBOARD_ROUTE = '/dashboard'
  const isDashboard = location.pathname === DASHBOARD_ROUTE

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setShowNotifications(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const getNotifIcon = (type: string) => {
    switch (type) {
      case 'success': return <div className="h-2 w-2 rounded-full bg-green-500" />
      case 'error': return <div className="h-2 w-2 rounded-full bg-red-500" />
      case 'warning': return <div className="h-2 w-2 rounded-full bg-yellow-500" />
      default: return <div className="h-2 w-2 rounded-full bg-blue-500" />
    }
  }

  return (
    <header className="flex h-16 items-center justify-between gap-3 border-b border-gray-200 bg-panel px-4 lg:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <IconButton
          variant="ghost"
          size="sm"
          className="shrink-0 lg:hidden"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Open menu"
        >
          <Menu className="h-5 w-5" />
        </IconButton>

        {/* §2: the sidebar collapse control sits in the top/breadcrumb area,
            matching the reference. It is the only collapse control. */}
        <IconButton
          variant="ghost"
          size="sm"
          className="hidden shrink-0 lg:inline-flex"
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <PanelLeft className="h-[18px] w-[18px]" strokeWidth={1.75} />
        </IconButton>

        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 text-sm">
          {/* §3: Home actually navigates to the dashboard from every section. */}
          <Link
            to={DASHBOARD_ROUTE}
            onClick={() => { setMobileMenuOpen(false); setShowNotifications(false) }}
            aria-label="Home"
            aria-current={isDashboard ? 'page' : undefined}
            className="shrink-0 rounded text-gray-500 transition-colors hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
          >
            Home
          </Link>
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-gray-500" aria-hidden="true" />
          <span className="truncate font-medium text-primary-400">{currentPageLabel}</span>
        </nav>
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <div ref={notifRef} className="relative">
          <div className="relative">
            <IconButton
              variant="ghost"
              size="sm"
              onClick={() => setShowNotifications(!showNotifications)}
              aria-label="Notifications"
            >
              <Bell className="h-5 w-5" />
            </IconButton>
            {unreadCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white">
                {unreadCount > 9 ? '9+' : unreadCount}
              </span>
            )}
          </div>
          {showNotifications && (
            <div className="absolute right-0 top-full z-50 mt-2 w-80 rounded-xl border border-gray-200 bg-panel shadow-xl animate-[scaleIn_150ms_ease-out]">
              <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
                <h3 className="text-sm font-semibold text-gray-900">Notifications</h3>
                <div className="flex items-center gap-1">
                  {notifications.length > 0 && (
                    <>
                      <button
                        onClick={markAllNotificationsRead}
                        className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                        title="Mark all as read"
                      >
                        <CheckCheck className="h-4 w-4" />
                      </button>
                      <button
                        onClick={clearNotifications}
                        className="rounded p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                        title="Clear all"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
              <div className="max-h-80 overflow-y-auto">
                {notifications.length === 0 ? (
                  <div className="py-8 text-center text-sm text-gray-500">No notifications</div>
                ) : (
                  notifications.slice(0, 10).map(notif => (
                    <button
                      key={notif.id}
                      onClick={() => markNotificationRead(notif.id)}
                      className={[
                        'flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-gray-50',
                        notif.read ? 'opacity-60' : '',
                      ].join(' ')}
                    >
                      <div className="mt-1.5 shrink-0">{getNotifIcon(notif.type)}</div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="truncate text-sm font-medium text-gray-900">{notif.title}</p>
                          {notif.timestamp && (
                            <span className="shrink-0 text-[11px] text-gray-500">
                              {formatRelativeTime(notif.timestamp)}
                            </span>
                          )}
                        </div>
                        {notif.description && (
                          <p className="mt-0.5 text-xs text-gray-500 line-clamp-2">{notif.description}</p>
                        )}
                      </div>
                      {!notif.read && <div className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary-500" />}
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
        <IconButton
          variant="ghost"
          size="sm"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
        >
          {theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
        </IconButton>
      </div>
    </header>
  )
}

export default Header