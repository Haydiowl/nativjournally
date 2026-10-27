# nativJournal — Full Implementation Plan

## Current State Summary

| Aspect | Status |
|--------|--------|
| Framework | React 19 + TypeScript + Vite 8 |
| Package Manager | npm |
| Routing | React Router v7 (9 routes, no lazy loading) |
| Styling | Tailwind CSS 4 + CSS custom properties |
| State | Zustand (in-memory only, no persistence) |
| UI Components | 16 reusable components (complete) |
| Pages | 8 pages (basic implementations) |
| Build | Passes (752KB JS, 25KB CSS) |
| TypeScript | 0 errors |

---

## Phase 1: Foundation & Design System ✅ COMPLETE

**Status:** Already implemented.

**Delivered:**
- Design tokens (colors, spacing, typography, radius, shadows, breakpoints)
- Global CSS with animations
- 16 reusable UI components: Button, IconButton, Input, Select, Dropdown, Tabs, Card, Badge, Tooltip, Modal, Drawer, Toast, Loading, EmptyState, ErrorState, Skeleton
- Showcase page at `/showcase`

---

## Phase 2: Application Shell & Navigation

**Goal:** Polish the application shell — sidebar, header, routing, and navigation interactions.

### Screens
- Layout (sidebar + header + content area)

### Components
- Sidebar (enhanced): collapsible on mobile, active states, tooltips on collapsed state
- Header (enhanced): functional search bar, notification dropdown, user menu dropdown
- Breadcrumb navigation
- Page transition animations

### Interactions
- Sidebar collapse/expand (hamburger menu on mobile)
- Header search filters trades globally
- Notification bell opens dropdown with recent notifications
- User menu opens dropdown with profile/settings/logout
- Active nav item highlighting
- Smooth page transitions

### Data Requirements
- Navigation items configuration
- User profile data (from store)
- Notification data (new — add to store)

### Reference Frames
- `reference/screens/1.png`, `2.png`, `3.png` — full page layouts showing sidebar/header
- `reference/screens/dashboard/rect10-16.png` — dashboard card layouts

### Dependencies
- Phase 1 (UI components)

### Files to Modify
- `src/components/Sidebar.tsx` — add collapse, mobile drawer
- `src/components/Header.tsx` — functional search, notification dropdown, user menu
- `src/components/Layout.tsx` — responsive layout, page transitions
- `src/store/useTradeStore.ts` — add notifications state
- `src/App.tsx` — add lazy loading with React.lazy

---

## Phase 3: Dashboard / Overview

**Goal:** Build a rich dashboard matching the reference layout.

### Screens
- Dashboard (main overview page)

### Components
- StatCard (reusable metric card with icon, trend, sparkline)
- EquityCurveChart (line chart showing cumulative P&L over time)
- WinRateGauge (circular progress showing win rate)
- RecentTradesList (last 5-10 trades with quick actions)
- TopStrategies (ranked list of strategies by P&L)
- MarketExposure (pie chart of exposure by symbol/sector)
- TradingActivityHeatmap (calendar heatmap of trade frequency)
- QuickActions (floating action button for quick trade entry)

### Interactions
- Stat cards animate on mount
- Charts are interactive (hover tooltips, zoom)
- Recent trades are clickable → navigate to trade details
- Time range selector (7D, 1M, 3M, 6M, 1Y, All)
- Refresh button reloads data
- Empty state when no trades exist

### Data Requirements
- Trades (from store)
- Computed metrics: total P&L, win rate, profit factor, avg win/loss, max drawdown
- Time-series data for equity curve
- Strategy performance aggregation

### Reference Frames
- `reference/screens/1.png`, `2.png`, `3.png` — full dashboard layouts
- `reference/screens/dashboard/rect10-16.png` — individual dashboard cards
- `reference/screens/dashboard/change.png` — change/transaction view

### Dependencies
- Phase 1 (UI components)
- Phase 2 (shell, navigation)

### Files to Modify
- `src/pages/Dashboard.tsx` — complete rewrite
- `src/hooks/useTrades.ts` — add more computed metrics
- `src/components/ui/StatCard.tsx` — new component
- `src/components/ui/EquityCurve.tsx` — new component

---

## Phase 4: Trade Journal

**Goal:** Full-featured trade journal with table, filters, sorting, and bulk actions.

### Screens
- Trade Journal (main table view)

### Components
- TradeTable (sortable, filterable table)
- TradeRow (individual row with actions)
- FilterBar (status, strategy, date range, symbol filters)
- SortHeader (clickable column headers)
- BulkActions (select all, delete selected, export)
- Pagination (page through results)
- ColumnVisibility (toggle which columns to show)

### Interactions
- Click row → navigate to trade details
- Sort by any column (asc/desc)
- Filter by status, strategy, date range, symbol
- Search within table
- Bulk select and delete
- Export to CSV
- Pagination
- Column visibility toggle
- Row hover actions (edit, delete, duplicate)
- Empty state when no trades match filters

### Data Requirements
- Trades (from store)
- Filter/sort state (local to page)
- Pagination state

### Reference Frames
- `reference/screens/1.png`, `2.png`, `3.png` — table layouts
- `reference/screens/dashboard/change.png` — trade change view

### Dependencies
- Phase 1 (UI components)
- Phase 2 (shell)
- Phase 3 (dashboard patterns)

### Files to Modify
- `src/pages/Journal.tsx` — complete rewrite
- `src/components/ui/TradeTable.tsx` — new component
- `src/components/ui/FilterBar.tsx` — new component

---

## Phase 5: Add Trade Flow

**Goal:** Multi-step trade entry form with validation and confirmation.

### Screens
- Add Trade (form page)

### Components
- TradeForm (multi-section form)
- FormSection (collapsible sections: Basic, Pricing, Strategy, Notes)
- SymbolInput (autocomplete with common symbols)
- PriceCalculator (live P&L calculation as you type)
- TagSelector (visual tag picker)
- FormValidation (inline error messages)
- SubmitConfirmation (review before saving)

### Interactions
- Live P&L calculation as entry/exit prices change
- Form validation on blur and submit
- Auto-save draft to localStorage
- Symbol autocomplete
- Tag multi-select
- Submit → confirmation modal → save → navigate to journal
- Cancel → confirm discard if form is dirty
- Keyboard shortcut: Ctrl+Enter to submit

### Data Requirements
- Trade data structure
- Strategies list (from data)
- Tags list (from data)
- Draft persistence (localStorage)

### Reference Frames
- `reference/screens/dashboard/change.png` — trade entry/change form

### Dependencies
- Phase 1 (UI components)
- Phase 2 (shell)
- Phase 4 (journal — navigate back after save)

### Files to Modify
- `src/pages/AddTrade.tsx` — complete rewrite
- `src/components/ui/TradeForm.tsx` — new component
- `src/components/ui/PriceCalculator.tsx` — new component

---

## Phase 6: Trade Details, Edit & Delete

**Goal:** Full trade detail view with edit capability and safe delete.

### Screens
- Trade Details (single trade view)
- Edit Trade (modal or page)

### Components
- TradeDetailHeader (symbol, date, side, status badges)
- TradeMetricsGrid (P&L, quantity, prices, risk/reward)
- TradeNotes (editable notes section)
- TradeTags (visual tag display)
- EditTradeModal (modal form for editing)
- DeleteConfirmationModal (with type-to-confirm)
- TradeTimeline (visual timeline of trade events)

### Interactions
- View all trade details
- Edit trade (opens modal with pre-filled form)
- Delete trade (confirmation modal with type-to-confirm)
- Duplicate trade (creates copy with new ID)
- Share trade (copy link to clipboard)
- Print trade (print-friendly view)
- Navigate to related trades (same symbol/strategy)

### Data Requirements
- Single trade (from store by ID)
- Related trades (same symbol or strategy)

### Reference Frames
- `reference/screens/dashboard/change.png` — trade detail/change view
- `reference/screens/1.png`, `2.png`, `3.png` — detail layouts

### Dependencies
- Phase 1 (UI components)
- Phase 2 (shell)
- Phase 4 (journal — navigate back)
- Phase 5 (form patterns)

### Files to Modify
- `src/pages/TradeDetails.tsx` — complete rewrite
- `src/components/ui/EditTradeModal.tsx` — new component
- `src/components/ui/DeleteConfirmation.tsx` — new component

---

## Phase 7: Calendar

**Goal:** Full monthly calendar with trade activity visualization.

### Screens
- Calendar (monthly view)

### Components
- CalendarGrid (full month grid)
- CalendarDay (individual day cell with trade indicators)
- CalendarHeader (month navigation, view switcher)
- TradeSummaryPanel (side panel showing selected day's trades)
- CalendarLegend (color coding explanation)
- MiniCalendar (small date picker)

### Interactions
- Month navigation (prev/next/today)
- Click day → show trades for that day in side panel
- Click trade in side panel → navigate to trade details
- View switcher (month/week/day)
- Color-coded trade indicators (green=profit, red=loss)
- Hover day → tooltip with trade count and total P&L
- Drag to select date range

### Data Requirements
- Trades grouped by date
- Daily P&L aggregation

### Reference Frames
- `reference/screens/1.png`, `2.png`, `3.png` — calendar views

### Dependencies
- Phase 1 (UI components)
- Phase 2 (shell)

### Files to Modify
- `src/pages/Calendar.tsx` — complete rewrite (currently only shows one week)
- `src/components/ui/CalendarGrid.tsx` — new component

---

## Phase 8: Analytics / Performance

**Goal:** Comprehensive analytics dashboard with multiple chart types and metrics.

### Screens
- Analytics (performance analysis page)

### Components
- PerformanceOverview (key metrics row)
- EquityCurveChart (cumulative P&L over time)
- WinRateChart (win rate over time, rolling)
- StrategyBreakdown (bar chart: P&L by strategy)
- SymbolBreakdown (bar chart: P&L by symbol)
- DayOfWeekAnalysis (bar chart: performance by day)
- MonthlyReturns (heatmap table: monthly returns)
- DrawdownChart (underwater chart)
- TradeDistribution (histogram of trade P&L)
- RiskMetrics (Sharpe, Sortino, max drawdown, profit factor)

### Interactions
- Time range selector
- Chart type toggles
- Hover tooltips on all charts
- Click chart element → filter trades
- Export chart as image
- Compare periods

### Data Requirements
- All trades (from store)
- Computed: equity curve, rolling win rate, strategy/symbol aggregation, monthly returns, drawdown, risk metrics

### Reference Frames
- `reference/screens/1.png`, `2.png`, `3.png` — analytics layouts
- `reference/screens/dashboard/rect10-16.png` — chart card layouts

### Dependencies
- Phase 1 (UI components)
- Phase 2 (shell)
- Phase 3 (dashboard patterns)

### Files to Modify
- `src/pages/Analytics.tsx` — complete rewrite
- `src/components/ui/charts/` — new chart components
- `src/hooks/useAnalytics.ts` — new hook for computed analytics

---

## Phase 9: Portfolio / Accounts

**Goal:** Portfolio overview with positions, allocation, and performance.

### Screens
- Portfolio (portfolio overview page)

### Components
- PortfolioSummary (total value, P&L, positions count)
- PositionsTable (open positions with live-ish updates)
- AllocationChart (pie/donut chart of portfolio allocation)
- AccountBalance (balance history chart)
- PerformanceAttribution (waterfall chart)
- RiskExposure (sector/symbol exposure bars)

### Interactions
- View open vs closed positions
- Sort positions by P&L, size, date
- Click position → trade details
- Filter by symbol, side, status
- Time range selector

### Data Requirements
- Trades aggregated by symbol
- Position sizing calculations
- Allocation percentages

### Reference Frames
- `reference/screens/1.png`, `2.png`, `3.png` — portfolio layouts

### Dependencies
- Phase 1 (UI components)
- Phase 2 (shell)
- Phase 3 (dashboard patterns)

### Files to Modify
- `src/pages/Portfolio.tsx` — complete rewrite
- `src/components/ui/PositionsTable.tsx` — new component

---

## Phase 10: Alerts / Notifications

**Goal:** Notification center with alerts for trading events.

### Screens
- Alerts (notifications page)
- NotificationCenter (dropdown in header)

### Components
- NotificationList (list of notifications)
- NotificationItem (individual notification with icon, title, time)
- AlertRules (configure alert rules)
- NotificationSettings (preferences)
- NotificationBadge (unread count)

### Interactions
- View all notifications
- Mark as read/unread
- Delete notification
- Clear all
- Configure alert rules (price targets, P&L thresholds)
- Enable/disable notification types
- Real-time notifications (simulated)

### Data Requirements
- Notifications array (new — add to store)
- Alert rules configuration
- Notification preferences

### Reference Frames
- `reference/screens/1.png`,`2.png` — notification layouts

### Dependencies
- Phase 1 (UI components)
- Phase 2 (shell, header notification bell)

### Files to Create
- `src/pages/Alerts.tsx` — new page
- `src/components/ui/NotificationList.tsx` — new component
- `src/components/ui/AlertRules.tsx` — new component
- `src/store/useTradeStore.ts` — add notifications state

---

## Phase 11: Settings & Profile

**Goal:** Full settings page with profile, preferences, and data management.

### Screens
- Settings (settings page with tabs)

### Components
- SettingsTabs (Profile, Preferences, Data, Notifications)
- ProfileSection (avatar, name, email, bio)
- PreferencesSection (theme, currency, date format, defaults)
- DataSection (import, export, clear data, backup)
- NotificationPrefs (email, push, in-app toggles)
- AccountSection (subscription, billing)

### Interactions
- Edit profile → save to store
- Change preferences → apply immediately
- Import trades (CSV/JSON upload)
- Export trades (CSV/JSON download)
- Clear all data (with confirmation)
- Toggle notification preferences
- Change theme (light/dark mode)

### Data Requirements
- User profile (from store)
- Preferences (from store)
- Import/export functionality

### Reference Frames
- `reference/screens/1.png`,`2.png` — settings layouts

### Dependencies
- Phase 1 (UI components)
- Phase 2 (shell)

### Files to Modify
- `src/pages/Settings.tsx` — complete rewrite
- `src/store/useTradeStore.ts` — add profile/preferences state
- `src/components/ui/SettingsTabs.tsx` — new component

---

## Phase 12: Search, Filters & Secondary Interactions

**Goal:** Global search, advanced filtering, keyboard shortcuts, and power-user features.

### Screens
- Global Search (Cmd+K palette)
- Advanced Filters (on journal/analytics)

### Components
- CommandPalette (Cmd+K global search)
- FilterChips (active filters display)
- DateRangePicker (custom date range selection)
- SavedFilters (save/load filter presets)
- KeyboardShortcuts (shortcut reference)
- BulkOperations (bulk edit, delete, tag)

### Interactions
- Cmd+K opens command palette
- Search across all trades, symbols, strategies
- Advanced filter builder
- Save/load filter presets
- Keyboard shortcuts for navigation
- Bulk operations on selected trades
- URL-based filtering (shareable links)

### Data Requirements
- All trades (from store)
- Saved filters (localStorage)
- URL query parameters

### Reference Frames
- `reference/screens/1.png`,`2.png` — search/filter layouts

### Dependencies
- Phase 1 (UI components)
- Phase 2 (shell)
- Phase 4 (journal — advanced filters)
- Phase 8 (analytics — filtering)

### Files to Create
- `src/components/ui/CommandPalette.tsx` — new component
- `src/components/ui/DateRangePicker.tsx` — new component
- `src/components/ui/SavedFilters.tsx` — new component
- `src/hooks/useKeyboardShortcuts.ts` — new hook

---

## Phase 13: Responsive Implementation

**Goal:** Full responsive design for mobile, tablet, and desktop.

### Screens
- All pages (responsive adaptations)

### Components
- MobileNavigation (bottom tab bar)
- MobileHeader (compact header)
- ResponsiveTable (card view on mobile)
- ResponsiveChart (simplified charts on mobile)
- TouchFriendlyControls (larger tap targets)

### Interactions
- Mobile bottom navigation
- Swipe gestures (swipe to delete, swipe to edit)
- Pull-to-refresh
- Responsive breakpoints (sm, md, lg, xl)
- Touch-friendly tap targets (min 44px)
- Horizontal scroll for tables on mobile

### Data Requirements
- None (layout only)

### Reference Frames
- `reference/screens/1.png`,`2.png` — responsive layouts

### Dependencies
- All previous phases

### Files to Modify
- `src/components/Layout.tsx` — responsive layout
- `src/components/Sidebar.tsx` — mobile drawer
- `src/components/Header.tsx` — mobile header
- All page components — responsive adaptations

---

## Phase 14: Data Persistence & Cross-Screen Sync

**Goal:** Persistent data with localStorage/IndexedDB and real-time cross-screen synchronization.

### Screens
- All pages (with persistent data)

### Components
- PersistenceLayer (localStorage/IndexedDB adapter)
- SyncIndicator (show sync status)
- ConflictResolver (handle data conflicts)
- OfflineIndicator (show offline status)

### Interactions
- Auto-save on every change
- Data persists across page refreshes
- Cross-tab synchronization (BroadcastChannel)
- Export/import full database
- Data migration on schema changes
- Offline support (queue changes when offline)

### Data Requirements
- All store data persisted
- Schema versioning
- Migration support

### Reference Frames
- N/A (infrastructure)

### Dependencies
- All previous phases

### Files to Modify
- `src/store/useTradeStore.ts` — add persistence middleware
- `src/store/persistence.ts` — new persistence layer
- `src/hooks/useSync.ts` — new sync hook

---

## Phase 15: Complete Interaction Audit

**Goal:** Audit every interactive element and ensure all states are handled.

### Screens
- All pages (interaction audit)

### Components
- N/A (audit only)

### Interactions
- Every button has a real action
- Every link navigates
- Every dropdown opens
- Every modal works
- Every form submits
- Every filter filters
- Every search searches
- Every delete confirms
- All hover/focus/active/selected/disabled states
- All loading/success/error states
- All empty states
- All keyboard interactions
- All touch interactions

### Data Requirements
- N/A (audit only)

### Reference Frames
- All reference screenshots
- Reference recording

### Dependencies
- All previous phases

### Files to Modify
- All files as needed based on audit findings

---

## Phase 16: Visual Fidelity & Final QA

**Goal:** Pixel-perfect comparison with reference and final quality assurance.

### Screens
- All pages (visual comparison)

### Components
- N/A (visual polish)

### Interactions
- All interactions verified against reference recording
- All animations match reference
- All transitions are smooth
- All spacing matches reference
- All typography matches reference
- All colors match reference

### Data Requirements
- N/A (visual only)

### Reference Frames
- All reference screenshots
- Reference recording (Mockup.mp4)

### Dependencies
- All previous phases

### Files to Modify
- All files as needed based on visual comparison

---

## Architecture Summary

### Data Flow
```
User Interaction → Component → Hook → Zustand Store → Persistence Layer
                                         ↓
                                    All subscribed components re-render
```

### State Architecture
```
useTradeStore (Zustand)
├── trades: Trade[]
├── notifications: Notification[]
├── user: { name, email, role, avatar }
├── preferences: { theme, currency, dateFormat }
├── filter: string
├── searchQuery: string
├── selectedTrade: Trade | null
└── UI state: sidebarCollapsed, commandPaletteOpen, etc.
```

### Routing Architecture
```
/ → Dashboard
/journal → Trade Journal
/add-trade → Add Trade
/trade/:id → Trade Details
/calendar → Calendar
/analytics → Analytics
/portfolio → Portfolio
/alerts → Alerts (new)
/settings → Settings
/showcase → Component Showcase (dev only)
```

### Component Architecture
```
src/components/
├── ui/           # 16+ reusable primitives
├── layout/       # Layout, Sidebar, Header
├── charts/       # Chart wrappers
└── feature/      # Feature-specific components

src/pages/        # 9 page components
src/store/        # Zustand stores
src/hooks/        # Custom hooks
src/utils/        # Utility functions
src/data/         # Static data
src/types/        # TypeScript types
src/styles/       # Global styles + tokens
```

### Dependency Graph
```
Phase 1 (Foundation) ← Phase 2 (Shell) ← Phase 3 (Dashboard)
                                         ← Phase 4 (Journal) ← Phase 5 (Add Trade)
                                         ← Phase 6 (Trade Details)
                                         ← Phase 7 (Calendar)
                                         ← Phase 8 (Analytics)
                                         ← Phase 9 (Portfolio)
                                         ← Phase 10 (Alerts)
                                         ← Phase 11 (Settings)
                                         ← Phase 12 (Search/Filters)
                                         ← Phase 13 (Responsive)
                                         ← Phase 14 (Persistence)
                                         ← Phase 15 (Audit)
                                         ← Phase 16 (Visual QA)
```

---

## Key Gaps to Address

| Gap | Phase | Priority |
|-----|-------|----------|
| No persistence (data lost on refresh) | 14 | Critical |
| Header search is decorative | 2 | High |
| Calendar only shows one week | 7 | High |
| No alerts/notifications page | 10 | High |
| No responsive design | 13 | High |
| No lazy loading | 2 | Medium |
| No loading states on pages | 3-9 | Medium |
| No error handling on pages | 3-9 | Medium |
| Edit button on TradeDetails doesn't work | 6 | Medium |
| Delete uses window.confirm (not polished) | 6 | Medium |
| No toast notifications on actions | 3-9 | Medium |
| No keyboard shortcuts | 12 | Low |
| No CSV export | 4 | Low |
| No command palette | 12 | Low |
| Bundle size (752KB) | 2 | Low |