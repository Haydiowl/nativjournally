# nativJournal Specification

## Overview

nativJournal is a functional trading journal application that allows users to track, analyze, and manage their trading activity. It is based on the UltraTrader reference application with intentional branding changes.

## Branding Changes

- **Application Name**: UltraTrader → nativJournal
- **Primary Color**: Blue (#3B82F6) → Orange (#F97316)
- All other design elements remain faithful to the reference

## Core Features

### Phase 0 - Project Inspection
- Project structure setup
- Reference material catalog
- Implementation plan documentation

### Phase 1 - Foundation & Design System
- Design tokens (colors, spacing, typography)
- Global styles and CSS foundation
- Tailwind configuration with orange primary

### Phase 2 - Application Shell & Navigation
- Sidebar navigation with 7 sections
- Header with search and notifications
- Routing setup (React Router)

### Phase 3 - Dashboard/Overview
- Key metrics cards (P&L, Trades, Win Rate)
- Recent trades list
- Performance summary

### Phase 4 - Trade Journal
- Full trade table with all columns
- Search functionality
- Filter by status
- Click to view details

### Phase 5 - Add Trade Flow
- Multi-field form with validation
- Strategy selection
- Tags selection
- Save and cancel actions

### Phase 6 - Trade Details, Edit, Delete
- Detailed trade view
- Edit functionality
- Delete with confirmation
- Summary panel

### Phase 7 - Calendar
- Monthly calendar view
- Trade markers per day
- Navigation between months

### Phase 8 - Analytics/Performance
- P&L by Strategy chart
- Strategy Distribution pie chart
- Daily P&L area chart

### Phase 9 - Portfolio/Accounts
- Symbol-level summary
- P&L aggregation per symbol
- Side information

### Phase 10 - Alerts/Notifications
- Notification bell
- Alert management

### Phase 11 - Settings and Profile
- Profile editing
- Role management
- Save confirmation

### Phase 12 - Search, Filters and secondary interactions
- Global search
- Advanced filtering
- Sorting capabilities

### Phase 13 - Responsive implementation
- Mobile-first responsive design
- Adapted layouts for all screen sizes

### Phase 14 - Data persistence and cross-screen synchronization
- Central state management (Zustand)
- Shared trade data across all screens
- Real-time synchronization

### Phase 15 - Complete interaction audit
- All interactive elements verified
- Hover, focus, active, selected states
- Loading, success, error states

### Phase 16 - Visual fidelity and final QA
- Pixel-perfect comparison with reference
- All discrepancies resolved
- Final validation

## Data Architecture

All trades are stored in a central Zustand store (`src/context/AppContext.tsx`). Trades are shared across:
- Dashboard
- Trade Journal
- Trade Details
- Calendar
- Analytics
- Portfolio
- Statistics

When a trade changes, every dependent screen reflects the change.

## Technology Stack

- **Framework**: React 19 with TypeScript
- **Bundler**: Vite
- **Router**: React Router v7
- **State Management**: Zustand
- **Charts**: Recharts
- **Styling**: Tailwind CSS 4
- **Icons**: Lucide React
- **Date**: date-fns

## Project Structure

```
src/
├── components/     # Reusable UI components
│   ├── Layout.tsx
│   ├── Sidebar.tsx
│   └── Header.tsx
├── pages/          # Page-level components
│   ├── Dashboard.tsx
│   ├── Journal.tsx
│   ├── AddTrade.tsx
│   ├── TradeDetails.tsx
│   ├── Calendar.tsx
│   ├── Analytics.tsx
│   ├── Portfolio.tsx
│   └── Settings.tsx
├── context/        # Global state
│   └── AppContext.tsx
├── data/           # Static data and types
│   └── trades.ts
├── hooks/          # Custom hooks
│   └── useTrades.ts
├── styles/         # Global styles
│   └── index.css
└── utils/          # Utility functions
public/             # Static assets
reference/          # Reference screenshots and materials
```

## Reference Fidelity

The reference application is the source of truth. All implementations should match the reference screenshots and recording as closely as possible, with the branding changes applied.

## Gating Rules

Each phase must be completed and validated before proceeding to the next. At the end of every phase:
1. Run the application
2. Test functionality
3. Compare against reference screenshots
4. Fix all issues
5. Report status

Do not begin the next phase automatically. Wait for approval.