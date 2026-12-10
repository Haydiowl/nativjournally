import React, { useEffect, useRef, useState } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import {
  Monitor,
  BookOpen,
  Calendar,
  Table2,
  Target,
  BarChart3,
  Calculator,
  Wallet,
  Bell,
  Crosshair,
  LogOut,
  User as UserIcon,
  Settings,
  ChevronsUpDown,
} from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useToast } from './ui/Toast'
import { signOut } from '../lib/session'
import DarkSelect from './ui/DarkSelect'
import { portfolioOptions, ALL_PORTFOLIOS } from '../store/shellFilters'
import Tooltip from './ui/Tooltip'
import { useIdentity } from '../lib/auth/useIdentity'

type NavItem = { to: string; icon: React.ElementType; label: string; comingSoon?: boolean }

const isSafeAvatarUrl = (value: string | null | undefined): value is string => {
  if (!value) return false
  try {
    const url = new URL(value)
    return url.protocol === 'http:' || url.protocol === 'https:'
  } catch {
    return false
  }
}

const initialsFor = (name: string): string => {
  const trimmed = name.trim()
  if (!trimmed) return 'U'
  return trimmed.charAt(0).toUpperCase()
}

/**
 * Phase 1 shell structure, matched to the FreeTradeJournal reference.
 *
 * Reference-measured facts that drive the markup below:
 * - The collapse control lives at the TOP (top-left rail when collapsed,
 *   beside the app name when expanded) — never at the bottom.
 * - The portfolio/account switcher sits directly under the app name, with no
 *   visible field label, spanning the sidebar width, with chevrons on the right.
 * - A low-contrast divider separates the account area from navigation.
 * - Category headings are sentence case, small and muted (not uppercase).
 * - The active item uses a FILLED icon plus a coloured label on a subtle tint;
 *   inactive items use outline icons. Nothing is underlined.
 * - The user profile block is pinned to the bottom of the expanded sidebar.
 */
const mainNavItems: NavItem[] = [
  { to: '/dashboard', icon: Monitor, label: 'Dashboard' },
  { to: '/journal', icon: BookOpen, label: 'Journal' },
  { to: '/calendar', icon: Calendar, label: 'Calendar' },
  { to: '/trade-logs', icon: Table2, label: 'Trade Logs' },
]

const toolNavItems: NavItem[] = [
  { to: '/goals', icon: Target, label: 'Goals' },
  { to: '/analytics', icon: BarChart3, label: 'Trade Insights' },
  // Phase Final: implemented, so it is a normal navigation item again.
  { to: '/position-calculator', icon: Calculator, label: 'Position Calculator' },
  // My Edge: the single trading-improvement destination. Sub-areas (Edge
  // Finder, experiments, progress) live as tabs inside the page — never as
  // extra sidebar entries.
  { to: '/my-edge', icon: Crosshair, label: 'My Edge' },
]

// Portfolio and Alerts remain reachable: dropping them would orphan two working
// screens, so they live in their own group below Tools.
const accountNavItems: NavItem[] = [
  { to: '/portfolio', icon: Wallet, label: 'Portfolio' },
  // Correction Phase 1 §3: Alerts stays visible but archived for now.
  { to: '/alerts', icon: Bell, label: 'Alerts', comingSoon: true },
]

const Sidebar: React.FC = () => {
  const navigate = useNavigate()
  const toast = useToast()
  const {
    sidebarCollapsed,
    setSidebarCollapsed,
    mobileMenuOpen,
    setMobileMenuOpen,
    trades,
    portfolios,
    shellFilters,
    setShellFilters,
  } = useApp()
  const identityState = useIdentity()
  const [menuOpen, setMenuOpen] = useState(false)
  const [avatarError, setAvatarError] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const profileTriggerRef = useRef<HTMLButtonElement>(null)
  const topTriggerRef = useRef<HTMLButtonElement>(null)
  /** Which trigger opened the menu — Escape returns focus to it. */
  const openerRef = useRef<'top' | 'profile' | null>(null)

  const identity = identityState.status === 'ready' ? identityState.identity : null
  const displayName = identity?.displayName ?? 'Account'
  const displayEmail = identity?.email ?? 'Signed-in account'
  const showLoading = identityState.status === 'loading'
  const avatarUrl = !showLoading && !avatarError && isSafeAvatarUrl(identity?.avatarUrl) ? identity?.avatarUrl : null

  useEffect(() => {
    setAvatarError(false)
  }, [identity?.avatarUrl, identity?.userId, identityState.status])

  // Close the profile menu when clicking outside the menu and both triggers,
  // or pressing Escape. Trigger clicks are excluded so they toggle cleanly —
  // otherwise mousedown would close the menu right before click re-opens it
  // and the menu could never be closed from its own trigger.
  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (menuRef.current?.contains(t)) return
      if (profileTriggerRef.current?.contains(t)) return
      if (topTriggerRef.current?.contains(t)) return
      setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setMenuOpen(false)
      // Return focus to the trigger that opened the menu.
      const opener = openerRef.current === 'top' ? topTriggerRef.current : profileTriggerRef.current
      opener?.focus()
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  // Standard menu keyboard support: arrows move between items, Home/End jump.
  // (Tab/Enter/Space/Escape work natively on the buttons and the closer above.)
  const onMenuKeyDown = (e: React.KeyboardEvent) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []
    )
    if (items.length === 0) return
    const i = items.indexOf(document.activeElement as HTMLElement)
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      ;(items[i + 1] ?? items[0]).focus()
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      ;(items[i - 1] ?? items[items.length - 1]).focus()
    } else if (e.key === 'Home') {
      e.preventDefault()
      items[0].focus()
    } else if (e.key === 'End') {
      e.preventDefault()
      items[items.length - 1].focus()
    }
  }

  const handleNavClick = () => setMobileMenuOpen(false)

  /** Menu selection: close the menu and, on mobile, the drawer behind it. */
  const closeMenu = () => {
    setMenuOpen(false)
    setMobileMenuOpen(false)
  }

  const portfolioChoices = portfolioOptions(trades, portfolios).filter(o => o.value !== ALL_PORTFOLIOS)

  const navClass = (active: boolean) =>
    [
      // Compact reference sizing, lighter weight than the old text-sm/medium.
      'group flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] transition-colors duration-150',
      'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
      // No underline anywhere, active or hover (§10).
      'no-underline hover:no-underline',
      sidebarCollapsed ? 'justify-center px-0' : '',
      active
        ? 'bg-primary-600/12 font-medium text-primary-400'
        : 'font-normal text-gray-500 hover:bg-gray-100 hover:text-gray-900',
    ].join(' ')

  const renderItem = (item: NavItem) => {
    if (item.comingSoon) {
      return (
        <li key={item.to}>
          <span
            aria-disabled="true"
            title={`${item.label} — Coming soon`}
            className={[
              'flex items-center gap-3 rounded-lg px-3 py-2 text-[13px] text-gray-500 opacity-60',
              sidebarCollapsed ? 'justify-center px-0' : '',
            ].join(' ')}
          >
            <item.icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} aria-hidden="true" />
            {!sidebarCollapsed && (
              <>
                <span className="whitespace-nowrap">{item.label}</span>
                <span className="ms-auto rounded-full border border-line px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-gray-500">
                  Coming soon
                </span>
              </>
            )}
          </span>
        </li>
      )
    }

    const link = () => (
      <NavLink
        to={item.to}
        end={item.to === '/'}
        onClick={handleNavClick}
        title={sidebarCollapsed ? item.label : undefined}
        className={({ isActive }) => navClass(isActive)}
      >
        {({ isActive }) => (
          <>
            {/* §9: filled icon when active, outline when inactive. */}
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
          // Collapsed: the label disappears but the icon still needs a name.
          <Tooltip content={item.label} position="right">
            {link()}
          </Tooltip>
        ) : (
          <span className="block">{link()}</span>
        )}
      </li>
    )
  }

  const category = (label: string, items: NavItem[]) => (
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
          ? // Sign out is red in the default state, not only on hover — a
            // destructive action must read as destructive. red-600 is the
            // theme-flipped danger token (light red on dark sidebar, dark red
            // on light sidebar), so contrast holds in both themes.
            'text-red-600 hover:bg-red-500/10 hover:text-red-700'
          : // gray-900/100 are theme-flipped tokens (near-white on the dark
            // sidebar, near-black on the light one); the old hardcoded
            // #E5E7EB was invisible on the light sidebar.
            'text-gray-900 hover:bg-gray-100 hover:text-gray-900',
      ].join(' ')}
    >
      <Icon className={['h-4 w-4 shrink-0', danger ? 'text-red-600' : 'text-gray-500'].join(' ')} aria-hidden="true" />
      {label}
    </button>
  )

  const accountLabel = showLoading ? 'Account menu' : `Account menu for ${displayName}`

  const avatarNode = (sizeClass: string, textClass: string) => {
    if (avatarUrl) {
      return (
        <img
          src={avatarUrl}
          alt=""
          aria-hidden="true"
          className={`${sizeClass} shrink-0 rounded-full object-cover`}
          onError={() => setAvatarError(true)}
          referrerPolicy="no-referrer"
        />
      )
    }
    if (showLoading) {
      return <span className={`${sizeClass} shrink-0 animate-pulse rounded-full bg-gray-200`} aria-hidden="true" />
    }
    return (
      <span className={`flex ${sizeClass} shrink-0 items-center justify-center rounded-full bg-primary-600 ${textClass} font-semibold text-white`}>
        {initialsFor(displayName)}
      </span>
    )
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
        aria-label="Main navigation"
        className={[
          'fixed top-0 left-0 z-50 flex h-full flex-col bg-sidebar transition-all duration-300',
          sidebarCollapsed ? 'w-[68px]' : 'w-60',
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
          'border-r border-line/70',
        ].join(' ')}
      >
        {/* §5: app name and the collapse control share the TOP row. */}
        <div className="relative shrink-0">
          <div
            className={[
              'flex h-14 items-center',
              sidebarCollapsed ? 'justify-center px-2' : 'gap-2 px-4',
            ].join(' ')}
          >
            {/* §2: the collapse control is no longer duplicated here — it now
                lives in the top/breadcrumb area (Header). When collapsed the
                app identity collapses to the mark alone. */}
            <button
              type="button"
              ref={topTriggerRef}
              onClick={() => { openerRef.current = 'top'; setMenuOpen(o => !o) }}
              aria-label="Open account menu"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              className={[
                'flex min-w-0 items-center rounded-md text-left transition-opacity hover:opacity-80',
                'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500',
                sidebarCollapsed ? 'justify-center' : 'gap-2.5',
              ].join(' ')}
            >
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
                  <span className="block truncate text-[11px] leading-tight text-gray-500">Trading Journal</span>
                </span>
              )}
            </button>
          </div>
        </div>

        {/* §3: portfolio selector belongs to the sidebar, directly under the
            app name, with no dashboard-style field label. */}
        {!sidebarCollapsed && (
          <div className="px-4 pb-3">
            <DarkSelect
              id="sidebar-portfolio"
              aria-label="Portfolio"
              value={shellFilters.portfolio}
              onChange={v => setShellFilters({ portfolio: v })}
              options={portfolioChoices.map(o => ({ value: o.value, label: o.label }))}
              className="text-[13px]"
            />
          </div>
        )}

        {/* §4: low-contrast divider between the account area and navigation. */}
        <div className="mx-4 shrink-0 border-t border-line/70" aria-hidden="true" />

        <nav className="flex-1 overflow-y-auto px-4 py-3">
          {category('Main', mainNavItems)}
          {category('Tools', toolNavItems)}
          {category('Account', accountNavItems)}
        </nav>

        {/* §11: the user profile stays pinned to the bottom. The account menu
            lives here, anchored above the trigger by CSS alone (no measuring):
            expanded sidebar → above the profile block; collapsed → flyout to
            the right of the avatar. Only one menu exists — no duplicates. */}
        <div className="relative shrink-0 border-t border-line/70 p-3" ref={menuRef}>
          {menuOpen && (
            <div
              role="menu"
              aria-label="Account"
              onKeyDown={onMenuKeyDown}
              className={[
                'absolute z-50 rounded-lg border border-line bg-sidebar p-1 shadow-xl',
                sidebarCollapsed
                  ? 'bottom-1 left-full ml-2 w-48'
                  : 'right-3 bottom-full left-3 mb-3',
              ].join(' ')}
            >
              {menuItem('Profile', UserIcon, () => {
                closeMenu()
                navigate('/profile')
              })}
              {menuItem('Settings', Settings, () => {
                closeMenu()
                navigate('/settings')
              })}
              {menuItem('Sign out', LogOut, () => {
                closeMenu()
                // Ends the session — the app shell and every protected route become
                // inaccessible. No trading data, portfolios, goals, journals, or
                // settings are deleted.
                void (async () => {
                  const ok = await signOut()
                  if (!ok) {
                    toast.addToast({
                      title: 'Sign out failed',
                      description: 'Your session could not be ended. Please try again.',
                      variant: 'error',
                    })
                    return
                  }
                  // Fallback navigation: session state gate should transition to signed-out routes,
                  // but ensure the user leaves protected UI promptly.
                  navigate('/signin', { replace: true })
                })()
              }, true)}
            </div>
          )}
          {sidebarCollapsed ? (
            // Collapsed: avatar only, still at the bottom, still opens the menu.
            <div className="flex justify-center">
              <button
                type="button"
                ref={profileTriggerRef}
                onClick={() => { openerRef.current = 'profile'; setMenuOpen(o => !o); profileTriggerRef.current?.focus() }}
                aria-label={accountLabel}
                aria-expanded={menuOpen}
                className="flex h-8 w-8 items-center justify-center rounded-full bg-transparent text-sm font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
              >
                {avatarNode('h-8 w-8', 'text-sm')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              ref={profileTriggerRef}
              onClick={() => { openerRef.current = 'profile'; setMenuOpen(o => !o); profileTriggerRef.current?.focus() }}
              aria-label={accountLabel}
              aria-expanded={menuOpen}
              className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            >
              {avatarNode('h-8 w-8', 'text-sm')}
              <span className="min-w-0 flex-1">
                {showLoading ? (
                  <>
                    <span className="block h-3.5 w-24 animate-pulse rounded bg-gray-200" aria-hidden="true" />
                    <span className="mt-1 block h-3 w-32 animate-pulse rounded bg-gray-100" aria-hidden="true" />
                    <span className="sr-only">Loading account</span>
                  </>
                ) : (
                  <>
                    <span className="block truncate text-[13px] font-medium text-gray-900">{displayName}</span>
                    <span className="block truncate text-[11px] text-gray-500">{displayEmail}</span>
                  </>
                )}
              </span>
              <ChevronsUpDown className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
            </button>
          )}
        </div>
      </aside>
    </>
  )
}

export default Sidebar
