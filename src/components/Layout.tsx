import React from 'react'
import { Outlet } from 'react-router-dom'
import Sidebar from './Sidebar'
import Header from './Header'
import VerificationBanner from './auth/VerificationBanner'
import SyncStatusBar from './SyncStatusBar'
import SyncConflictPanel from './SyncConflictPanel'
import { useTradeStore } from '../store/useTradeStore'
import LogTradeOverlay from './logtrade/LogTradeOverlay'
import JournalEntryOverlay from './journal/JournalEntryOverlay'
import TradeImageDiagnosticPanel from './dev/TradeImageDiagnosticPanel'
import { trackEventOncePerSession } from '../lib/analytics/track'

const Layout: React.FC = () => {
  const { sidebarCollapsed } = useTradeStore()
  // Phase 4 §4: one anonymous product event per browser session — the honest
  // "app opened" signal behind the daily/weekly/monthly active counts. No
  // user identity, no timing detail beyond the server-stamped moment.
  trackEventOncePerSession('app_opened')

  return (
    <div className="flex h-screen overflow-hidden bg-panel">
      <Sidebar />
      <div
        className={[
          'flex flex-1 flex-col overflow-hidden transition-all duration-300',
          sidebarCollapsed ? 'lg:ml-[68px]' : 'lg:ml-60',
        ].join(' ')}
      >
        <Header />
        <VerificationBanner />
        <SyncStatusBar />
        <SyncConflictPanel />
        <main className="flex-1 overflow-y-auto">
          {/* Phase 1 §3 — the single horizontal spacing system.
              Tightened from `p-4 lg:p-6` to a consistent, slightly tighter
              responsive ramp, and the width cap raised so wide desktops get more
              usable space instead of centring a narrow column. Pages must NOT
              add their own horizontal padding — that is what caused the
              double-padding inconsistency. */}
          <div className="mx-auto w-full max-w-[1680px] px-4 py-4 sm:px-5 sm:py-5 lg:px-6">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Part 17: Log Trade renders over the active screen from anywhere. */}
      <LogTradeOverlay />
      {/* Phase 1 §1: the single Journal entry dialog, likewise global, so the
          Dashboard "New Entry" action and the Journal page share one component. */}
      <JournalEntryOverlay />
      {/* Temporary Day 4 diagnostic panel: dev-only trade image sync events. */}
      <TradeImageDiagnosticPanel />
    </div>
  )
}

export default Layout