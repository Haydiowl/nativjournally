import React, { useEffect, useRef, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Users as UsersIcon,
  BarChart3,
  CreditCard,
  Activity,
  LifeBuoy,
  Bell,
  ShieldCheck,
  Settings,
  LogOut,
  Monitor,
  Shield as AdminIcon,
  ChevronsUpDown,
} from 'lucide-react'
import { useAdminStore } from '../../store/adminStore'
import { adminLogout, AdminApiError } from '../../lib/admin/api'
import Tooltip from '../ui/Tooltip'

type AdminNavItem = { to: string; icon: React.ElementType; label: string }

/**
 * Admin navigation (PRD Phase 1 §3) with the exact shell conventions of the
 * main Sidebar: same widths, surfaces, brand block, category headings, active
 * treatment (filled icon + tint + primary text), profile block at the bottom.
 * The admin console is an isolated area — it shares NOTHING with the trading
 * app's sidebar state ("do not interfere with ordinary users' navigation").
 *
 * Every item resolves to a real route: implemented pages use <NavLink>,
 * later-phase modules navigate to dedicated "arrives in a later phase"
 * stub pages — no dead links.
 */
const coreNavItems: AdminNavItem[] = [
  { to: '/admin', icon: LayoutDashboard, label: 'Overview' },
  { to: '/admin/users', icon: UsersIcon, label: 'Users' },
  { to: '/admin/analytics', icon: BarChart3, label: 'Analytics' },
  { to: '/admin/subscriptions', icon: CreditCard, label: 'Subscriptions' },
]

const platformNavItems: AdminNavItem[] = [
  { to: '/admin/usage', icon: Activity, label: 'Product Usage' },
  { to: '/admin/support', icon: LifeBuoy, label: 'Support & Feedback' },
  { to: '/admin/notifications', icon: Bell, label: 'Notifications' },
]

const governanceNavItems: AdminNavItem[] = [
  { to: '/admin/security', icon: ShieldCheck, label: 'Security & Audit Logs' },
  { to: '/admin/settings', icon: Settings, label: 'Settings' },
]

const AdminSidebar: React.FC = () => {
  const navigate = useNavigate()
  const {
    sidebarCollapsed,
    setSidebarCollapsed,
    mobileMenuOpen,
    setMobileMenuOpen,
    setAuth,
  } = useAdminStore()
  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const profileTriggerRef = useRef<HTMLButtonElement>(null)
  const [signingOut, setSigningOut] = useState(false)

  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (menuRef.current?.contains(t)) return
      if (profileTriggerRef.current?.contains(t)) return
      setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false)
        profileTriggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const handleNavClick = () => setMobileMenuOpen(false)

  const navClass = (active: boolean) =>
    [
      'group flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] transition-colors duration-150',
      'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
      'no-underline hover:no-underline',
      sidebarCollapsed ? 'justify-center px-0' : '',
      active
        ? 'bg-primary-600/12 font-medium text-primary-400'
        : 'font-normal text-gray-500 hover:bg-gray-100 hover:text-gray-900',
    ].join(' ')

  const renderItem = (item: AdminNavItem) => {
    const link = () => (
      <NavLink
        to={item.to}
        end={item.to === '/admin'}
        onClick={handleNavClick}
        title={sidebarCollapsed ? item.label : undefined}
        className={({ isActive }) => navClass(isActive)}
      >
        {({ isActive }) => (
          <>
            <item.icon
              className="h-[18px] w-[18px] shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
              {...(isActive ? { fill: 'currentColor', fillOpacity: 0.18 } : {})}
            />
            {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
          </>
        )}
      </NavLink>
    )
    return (
      <li key={item.to}>
        {sidebarCollapsed ? (
          <Tooltip content={item.label} position="right">
            {link()}
          </Tooltip>
        ) : (
          <span className="block">{link()}</span>
        )}
      </li>
    )
  }

  const category = (label: string, items: AdminNavItem[]) => (
    <>
      {!sidebarCollapsed && (
        <p className="mb-1 mt-4 px-3 text-[11px] font-medium text-gray-500 first:mt-0">{label}</p>
      )}
      <ul className="space-y-0.5">{items.map(renderItem)}</ul>
    </>
  )

  const menuItem = (label: string, Icon: React.ElementType, onClick: () => void, danger = false) => (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={[
        'flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-[13px] transition-colors',
        'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
        danger
          ? 'text-red-600 hover:bg-red-500/10 hover:text-red-700'
          : 'text-gray-900 hover:bg-gray-100 hover:text-gray-900',
      ].join(' ')}
    >
      <Icon className={['h-4 w-4 shrink-0', danger ? 'text-red-600' : 'text-gray-500'].join(' ')} aria-hidden="true" />
      {label}
    </button>
  )

  const handleAdminSignOut = async () => {
    setMenuOpen(false)
    setMobileMenuOpen(false)
    setSigningOut(true)
    try {
      await adminLogout()
    } catch (e) {
      // The cookie is the session; even on transport failure the local
      // admin view must flip to the sign-in screen.
      if (!(e instanceof AdminApiError)) {
        // Unexpected: still sign the view out conservatively.
      }
    } finally {
      setSigningOut(false)
      setAuth('signedout')
    }
  }

  return (
    <>
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Admin navigation"
        className={[
          'fixed top-0 left-0 z-50 flex h-full flex-col bg-sidebar transition-all duration-300',
          sidebarCollapsed ? 'w-[68px]' : 'w-60',
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
          'border-r border-line/70',
        ].join(' ')}
      >
        {/* Brand block, mirrored from the main shell; the subtitle marks the
            area so an admin never mistakes which console they are in. */}
        <div className="relative shrink-0">
          <div className={['flex h-14 items-center', sidebarCollapsed ? 'justify-center px-2' : 'gap-2 px-4'].join(' ')}>
            <div className={['flex min-w-0 items-center', sidebarCollapsed ? '' : 'gap-2.5'].join(' ')}>
              <img
                src="/images/monovies-mark.png"
                alt=""
                aria-hidden="true"
                draggable={false}
                className="h-7 w-auto shrink-0 select-none"
              />
              {!sidebarCollapsed && (
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-gray-900">Monovise</span>
                  <span className="block truncate text-[11px] leading-tight text-gray-500">Admin Panel</span>
                </span>
              )}
            </div>
          </div>
        </div>

        {!sidebarCollapsed && (
          <div className="px-4 pb-3">
            <span
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-primary-100 bg-primary-50 px-3 py-1.5 text-[12px] font-medium text-primary-400"
              title="Sessions are verified by the server on every request"
            >
              <AdminIcon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              Server-verified session
            </span>
          </div>
        )}

        <div className="mx-4 shrink-0 border-t border-line/70" aria-hidden="true" />

        <nav className="flex-1 overflow-y-auto px-4 py-3">
          {category('Admin', coreNavItems)}
          {category('Platform', platformNavItems)}
          {category('Governance', governanceNavItems)}
        </nav>

        {/* Bottom identity block: the admin session is server-issued and has
            no user profile — labeled honestly as the server administrator. */}
        <div className="relative shrink-0 border-t border-line/70 p-3" ref={menuRef}>
          {menuOpen && (
            <div
              role="menu"
              aria-label="Admin account"
              className={[
                'absolute z-50 rounded-lg border border-line bg-sidebar p-1 shadow-xl',
                sidebarCollapsed ? 'bottom-1 left-full ml-2 w-48' : 'right-3 bottom-full left-3 mb-3',
              ].join(' ')}
            >
              {menuItem('Open trading app', Monitor, () => {
                setMenuOpen(false)
                navigate('/dashboard')
              })}
              {menuItem(signingOut ? 'Signing out…' : 'Sign out', LogOut, handleAdminSignOut, true)}
            </div>
          )}
          {sidebarCollapsed ? (
            <div className="flex justify-center">
              <button
                type="button"
                ref={profileTriggerRef}
                onClick={() => { setMenuOpen(o => !o); profileTriggerRef.current?.focus() }}
                aria-label="Admin account menu"
                aria-expanded={menuOpen}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-primary-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
              >
                <AdminIcon className="h-4 w-4 text-white" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              ref={profileTriggerRef}
              onClick={() => { setMenuOpen(o => !o); profileTriggerRef.current?.focus() }}
              aria-label="Admin account menu"
              aria-expanded={menuOpen}
              className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-600">
                <AdminIcon className="h-4 w-4 text-white" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium text-gray-900">Administrator</span>
                <span className="block truncate text-[11px] text-gray-500">Server session</span>
              </span>
              <ChevronsUpDown className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
            </button>
          )}
        </div>
      </aside>
    </>
  )
}

export { AdminSidebar }
export default AdminSidebar
