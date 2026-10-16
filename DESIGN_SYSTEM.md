# nativJournal Design System

> The active nativJournal theme is **dark**. This document describes the
> implemented dark theme (see `src/styles/tokens.css`, consumed via Tailwind v4
> `@theme`). There is no light theme.

## Foundations

### Surfaces & Backgrounds

| Token | Hex | Usage |
|-------|-----|-------|
| `panel` | #131315 | App background, page background, cards, modals |
| `elevated` | #1C1D22 | Inputs, dropdowns, pills, tab strips, table toolbar |
| `line` | #26262F | Borders, dividers |

Body background is `#131315`; base body text is `gray-800` (#DCDCE1).

### Primary Color (Blue)

| Token | Hex | Usage |
|-------|-----|-------|
| primary-50 | #0C1A33 | Selection background, soft tinted surfaces |
| primary-100 | #102549 | Soft tinted surfaces |
| primary-200 | #163760 | Soft borders |
| primary-300 | #93C5FD | Muted blue text |
| primary-400 | #60A5FA | Active tab text, links on dark, icons |
| primary-500 | #3B82F6 | Focus borders, dots, accents |
| primary-600 | #2563EB | Primary buttons, badges, active pills (`bg-primary-600/40` + `text-primary-400` for soft active states) |
| primary-700 | #1D4ED8 | Primary button hover |
| primary-800 | #1E40AF | Deep shade (rare) |
| primary-900 | #1E3A82 | Deep shade (rare) |

Primary buttons: `bg-primary-600` white text, hover `bg-primary-700`, disabled `opacity-60`.
Soft active state (tabs, presets, selected rows): `bg-primary-600/40 text-primary-400`.

### Text (inverted gray scale — higher number = lighter)

| Token | Hex | Usage |
|-------|-----|-------|
| gray-900 | #F5F5F7 | Headings, primary text |
| gray-800 | #DCDCE1 | Body text |
| gray-700 | #C4C6CD | Secondary text |
| gray-600 | #A0A3AC | Labels, muted text |
| gray-500 | #8B9098 | Hints, table headers |
| gray-400 | #6E6E77 | Placeholders, disabled |
| gray-300 | #33333E | Scrollbar thumb, strong borders |
| gray-200 | #26262F | Borders (alias of `line`) |
| gray-100 | #1E1E26 | Hover washes on dark |
| gray-50 | #1A1A20 | Pressed / deep washes |

> Palette-flip gotcha: `text-gray-900` renders near-white. White pills and
> light chips must use explicit dark text (`text-[#131315]`).

### Semantic Colors

| Token | Usage |
|-------|-------|
| green-500 #22C55E | Positive P&L, Buy side, success toasts |
| green-600 #51D5A4 | Bright green text on dark |
| red-500 #EF4444 | Negative P&L, Sell side, danger, error toasts |
| red-600 #F87171 | Bright red text on dark |
| blue-500 #3B82F6 | Info, portfolio dot, links on dark charts |
| yellow-500 #EAB308 | Warnings |
| green/red/blue/yellow `-50/-100` | Dark tinted washes for chips and banners |

## Theme (light / dark)

The app is **dark-first**. The gray ramp is deliberately inverted in
`src/styles/tokens.css` so that `gray-50` is the page surface and `gray-900` is
body text. Components consume those semantic names rather than literal colours,
which is what makes theming possible without touching them.

- **Palette source of truth:** `:root` in `src/styles/tokens.css`.
- **Light palette:** `:root[data-theme='light']` re-points the *same* variable
  names to light values. The selector is deliberately `:root[data-theme=...]`
  rather than `[data-theme=...]` — `styles/index.css` also declares an `@theme`
  block and loads *after* `tokens.css`, so the higher specificity is what
  guarantees the light values win regardless of cascade order.
- **Surfaces:** `body` uses `var(--color-panel)` rather than a literal
  `#131315`, so the page background follows the theme. Light also swaps in
  softer, tinted shadows.
- **State:** `useTheme()` (`src/hooks/useTheme.ts`) owns `theme`, `toggleTheme`
  and `setTheme`, and persists to `nativjournal:theme`. With nothing stored it
  falls back to `prefers-color-scheme`.
- **No flash of the wrong theme:** a small inline blocking script in
  `index.html` sets `data-theme` on `<html>` before first paint. It mirrors
  `useTheme` and must be kept in sync with it.
- **Toggle:** a Header `IconButton` showing `Sun` in dark mode and `Moon` in
  light, `aria-label="Switch to light theme"` / `"Switch to dark theme"`.
- **Colour rules that this exposed.** Non-token colours break in one theme, so:
  `text-white` is only ever used on a saturated fill (`bg-primary-600` and
  friends); on themeable surfaces use `text-gray-900`. The sidebar Log trade
  button and `ui/Tooltip` were both corrected from `text-white` to token-based
  colours because white-on-white made them invisible in light mode.
  `text-white` on `bg-white/20` in `ui/Tabs` is safe: that sits on the solid
  `bg-primary-600` active pill.

## Typography

### Font Family
- Primary: `-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Inter', ...`
- Monospace: `'SF Mono', 'Fira Code', ...` (prices)

### Scale
| Token | Size | Weight | Usage |
|-------|------|--------|-------|
| text-xs | 12px | 400/500/600 | Labels, badges, hints, calendar cells |
| text-sm | 14px | 400/500/600 | Body, table cells, buttons, inputs |
| text-base | 16px | 400/600 | Default body, h5 |
| text-lg | 18px | 600 | Section headings (h4) |
| text-xl | 20px | 600 | Modal titles, h3 |
| text-2xl | 24px | 700 | Page headings (h1 on cards) |
| text-3xl | 30px | 700 | Page headings |
| text-4xl | 36px | — | Hero stat values |

Line heights — tight 1.25 (headings), normal 1.5 (body), relaxed 1.75 (notes).

## Spacing System

Base unit 4px (`--space-*` tokens mirror Tailwind: 1=4px, 2=8px, 3=12px,
4=16px, 5=20px, 6=24px, 8=32px, 10=40px, 12=48px, 16=64px).
Page container: `max-w-7xl`, `p-4 lg:p-6`.

## Border Radius

Single source of truth. This table matches the implementation exactly.

| Token | Value | Usage |
|-------|-------|-------|
| sm | 4px | Checkboxes, small chips |
| md | 8px | **Form + button controls**: Button, IconButton, Input, Select, Tabs, Dropdown trigger, sidebar nav items, Log trade button, Log Trade overlay panel and tabs, Broker Sync selectable rows |
| lg | 12px | Floating surfaces: popovers, dropdown menus, tooltips, toasts, skeletons, large dashed drop zones (CSV / Screenshot import), the Instrument picker listbox |
| xl | 16px | Modals (`ui/Modal`) and the `ui/Card` surface |
| 2xl | 24px | Large panels |
| full | 9999px | Avatars, badges, token chips, dots |

**Why 8px for controls (Phase C6.2).** The NexxTrades reference was measured, not
assumed: a live reference button computes to exactly `8px`, and corner tracing on
`01_dashboard/0000.jpg` (Log trade button, "Set new goal", the "default" select,
the "New reminder" input, "Add") returns 3–6px before JPEG/antialiasing
inflation — i.e. a small radius, never 12px. The approved C4 Log Trade dialog and
method cards were already built at `rounded-[8px]` from that same measurement. The
shared UI kit was the outlier at `rounded-lg`, so the **kit was aligned to the
reference**, not the reverse. Cards (12/16px), modals (16px), popovers (12px) and
images keep their own radii, which the reference supports.

**Known difference:** the shared `ui/Card` uses `rounded-xl` (16px) while
selectable rows inside it use `rounded-md` (8px). Both are reference-derived;
left unchanged deliberately — normalising them is a visual change, not a
correctness fix.

**Radius audit (C9).** Every `rounded-*` usage in the app was audited. The app
already had no `rounded-2xl`/`rounded-3xl`, and the 86 `rounded-full` usages are
legitimate circles (avatars, status dots, badges, circular icon buttons). Three
genuinely over-rounded interactive surfaces were reduced:

| Surface | Before | After | Reason |
|---|---|---|---|
| CSV import drop zone | `rounded-xl` (16px) | `rounded-lg` (12px) | Large interactive zone; 16px read as excessive |
| Screenshot import drop zone | `rounded-xl` (16px) | `rounded-lg` (12px) | Same |
| Broker Sync selectable row | `rounded-lg` (12px) | `rounded-md` (8px) | Selectable row is a control, so it follows the 8px control rule |

Nothing else was flattened: cards keep 12/16px, pills and dots keep `full`, and
the documented distinctions above are unchanged.

## Shadows & Overlays

Modal/dropdown shadow: `shadow-2xl` / `shadow-xl`.
Overlay scrim: `bg-white/5 backdrop-blur-[2px]` with `fadeIn 200ms`.
Popovers/modals animate `scaleIn 150–200ms`.

## Component Patterns

### Buttons
- Primary: `h-11 (submit) / h-8–10`, `rounded-md` (8px), `bg-primary-600`, white semibold text, hover `bg-primary-700`.
- Default/secondary: `border-line bg-elevated text-gray-700`, hover `border-gray-500 text-gray-900`.
  (Never use `gray-100/200/300` as text — those are surface/border values on the inverted scale.)
- Danger: red tint; Ghost: transparent, hover `bg-gray-100` wash.
- Radius: `rounded-md` (8px) on every variant — see Border Radius above.
- Sizes: `xs` (h-8), `sm`, `md` (h-10). Disabled: `opacity-60` / `disabled:opacity-50`.
- Focus: `focus-visible:ring-2 ring-primary-500`.

### Inputs / Selects
- `rounded-md border-line bg-elevated px-3 py-2 text-sm text-gray-900 placeholder-gray-400`.
- Focus: `border-primary-500 ring-1 ring-primary-500`.
- Labels: `text-sm font-medium text-gray-800`; hints `text-xs text-gray-500`.
- Number inputs hide native spinners; datetime cells use `whitespace-nowrap`.
- Toggles: custom checkbox `h-4 w-4 rounded border-gray-500 text-primary-600`.

### Cards
- `rounded-xl border border-gray-200 bg-panel p-6` (border resolves to `#26262F`).
- Stat cards: label `text-xs text-gray-500`, value large semibold, icon in tinted rounded square.

### Modals (`ui/Modal`)
- Panel `max-w-{sm,md,lg,xl}`, `rounded-xl bg-panel shadow-2xl`, `max-h-[90vh]` with scrollable body.
- Header: title `text-lg font-semibold text-gray-900` + X `IconButton`; footer right-aligned actions.
- Wide form modals (Add/Edit Trade, Filters, Date Range): `max-w-2xl / max-w-lg`, custom header (title + X, no divider), tab strip `bg-elevated`, sticky footer with full-width Submit + Reset.

### Position Calculator (Phase Final)

Functional model follows the FreeTradeJournal Position Size Calculator
(live reference read on 2026-10-06, plus the captured frame in
`Free Trade Reference_pack/06_Position_Calculator/`). nativJournal keeps its own
shell, tokens and blue accent.

**Architecture (§33/§34).** All configuration and arithmetic live under
`src/lib/positionCalculator/`, separate from the UI:

| Module | Responsibility |
|---|---|
| `types.ts` | Shared types; supported currencies; rate provenance |
| `forexInstruments.ts` | 26 instruments (24 pairs + XAUUSD/XAGUSD) |
| `futuresContracts.ts` | 24 contracts with tick/point specs |
| `rates.ts` | Rate resolution + `manual` / `reference` / `unavailable` |
| `engine.ts` | Pure, deterministic calculation functions |
| `format.ts` | Display-only rounding/formatting |

`engine.ts` exposes `computeTargetRisk`, `pipValuePerStandardLot`,
`riskPerStandardLot`, `calculateForex`, `calculateFutures`, `calculate`,
`computeRiskReward`, `floorToIncrement`, `validateInputs` and `defaultInputs`.
No formula lives in JSX, and nothing depends on browser state.

**Rounding (§13/§24/§35).** `floorToIncrement` works in integer increments and
never rounds to nearest, so a position can never exceed the target risk. Lots use
the instrument's `lotIncrement` (0.01); contracts are whole numbers. Display keeps
instrument precision (`0.50`, `0.53`, `1.00`) and only rounds at the display
boundary.

**Pip model (§7/§10).** Metals are not treated as ordinary pairs: XAUUSD is
0.1 pip / 100 oz per lot, XAGUSD is 0.01 pip / 5,000 oz per lot, and JPY-quoted
pairs use a 0.01 pip. Pip value is derived from `pipSize × unitsPerLot` and
converted when the quote currency differs from the account currency.

**Rates (§11/§43).** There is no live rate provider, so nothing is invented and
no network call happens per keystroke. Rates resolve as `manual` (user-supplied),
`reference` (a static, clearly-labelled non-live table) or `unavailable` — and an
unavailable rate yields no position size rather than a misleading one. The UI
always states which source is in use, and a manual override input is available.

**Contract data source (§22).** Tick size, tick value and point value for all 24
contracts were read from the FreeTradeJournal calculator's own specification table
on 2026-10-06; they follow CME conventions (ES 0.25 / $12.50 / $50, MNQ
0.25 / $0.50 / $2). `pointValue` is always `tickValue × ticksPerPoint`.

**Layout.** Three columns at `xl` (inputs · results · specs), two at `lg`, one
stacked below. Panels use `rounded-lg` with restrained borders and `text-[13px]`
controls. Futures mode replaces currency selection with an explicit
"futures settle in US dollars" note, swaps pips for ticks, adds a
"Stop measured in [Ticks|Points]" switch, and never renders lots or pips.

**Safety behaviours.** Positions that round down to zero show an explanatory
message instead of a bare `0.00`. Validation blocks results while inputs are
invalid, so NaN/Infinity never reach the UI. Reset restores defaults and touches
no journal, goal, preset or trade data. The calculator is entirely stateless with
respect to persistence — no save action and no trade creation.

### Log Trade workspace (Phase 4)

**Reference caveat.** All three files in `Free Trade Reference_pack/05_Log_Trade/`
are byte-identical placeholders reading "NOT VISIBLE IN SOURCE VIDEO" — the
recording never showed Manual Entry, Imports or Broker Sync. The pack's own
`REFERENCE_INSTRUCTIONS.md` lists all three as not captured. §13's visual targets
were therefore taken from the written spec plus the reference conventions already
validated in Phases 1–3, not measured from a Log Trade frame.

- **§1 Entry.** Log Trade is not a sidebar item. It opens as an overlay from the
  Dashboard's Log Trade action; the route never changes and the active screen stays
  visible behind the scrim. `/log-trade` still resolves for direct links.
- **§2 Three top-level tabs** (`aria-label="Log Trade methods"`): Manual Entry,
  Imports, Broker / Exchange Sync.
- **§4 Imports** holds CSV and Chart Screenshot Import as an internal sub-switcher
  (`aria-label="Import methods"`), not top-level tabs.
- **§3 Manual Entry** is one `<form>` — instrument, direction, entry, stop loss,
  take profit, position size, confidence, notes, review, Save as Preset. Nothing is
  split across routes.
- **§6 Instrument selector.** `data/instruments.ts` holds a static catalog grouped
  into exactly four categories — **Currency Pairs, Indices, Crypto, Metals** —
  exposed as `role="tab"` chips (`aria-label="Instrument categories"`). Search spans
  every category; without a query only the active category is listed. Selected
  options carry `aria-selected` plus a check icon. Off-catalog symbols already in
  the journal appear in an optional trailing **Your journal** tab so no existing
  trade becomes unpickable. Arrow keys move, `Enter` selects (falling back to the
  raw upper-cased query), and `Escape` closes **only the picker** — it is handled in
  the capture phase so it cannot also dismiss the Log Trade overlay.
- **§7 Confidence** is ten 20px dots. Inactive dots are **stroke only**
  (`border-2 border-gray-400 bg-transparent`), levels at or below the current value
  are **filled** (`border-primary-500 bg-primary-500`). No stars, no slider, no
  pills, no percentage dropdown. Persistence is unchanged: dot *N* maps to the
  existing `[N*10-10, N*10]` range, so no migration.
- **§8 Presets** live in the top-left of Manual Entry above the form, each with
  apply and remove. Applying only populates fields — it never submits. Storage is
  the existing `useTradeStore` presets persisted to `nativjournal:manualPresets`.
  Review keeps exactly one explanatory note.
- **§5 Broker cards** put the logo **on top**, centred, at 36px
  (`h-9 w-9 shrink-0`) in a 2/3-up grid. `BrokerLogo` always paints its initials
  monogram as the base layer and overlays the image only once it loads, so a
  missing or slow logo degrades cleanly instead of leaving an empty hole.
- **§9/§10/§11/§12** Review validation, the C6 extraction pipeline and the CSV /
  broker integrations are unchanged; only their placement moved.

### Journal & Trade Logs (Phase 3 — FreeTradeJournal reference)

**Reference-pack caveat.** In `Free Trade Reference_pack/` the filenames are
mislabeled: `03_Journal/journal.png` actually shows the **Trade Log**, and
`04_Trade_Logs/trade-log.png` shows the **Dashboard**. A dedicated FreeTradeJournal
*Journal* frame was never captured (the pack's own `REFERENCE_INSTRUCTIONS.md`
lists several screens the recording does not show). So the Trade Log structure was
reproduced from the real reference frame, while the Journal was built to the
written Phase 3 spec plus the reference's shared conventions.

**§9 — the two pages are genuinely distinct.**

| | `/journal` (Journal) | `/trade-logs` (Trade Logs) |
|---|---|---|
| Focus | trading reflection & journal content | complete structured trade history |
| Content | Entries (reflection cards), Strategies, Tags, Mistakes | dense trade table |
| Search | no | yes, inside the page |
| Filters | no | yes, inside the page |
| Sorting / pagination / columns / export | no | yes |

`/trade-logs` is the single source of truth for trade history. It reuses the
existing `useJournal` hook and the existing `TradeTable`, `TradeCard`,
`FilterBar`, `Pagination` and `ColumnVisibility` components, so search semantics,
filters, sorting, selection and every trade calculation are unchanged — only the
page structure follows the reference.

**Trade Logs layout (§6/§7/§8)**

```
All Trades <count badge>                        [ Search ………… ]
Your trades from <oldest> – <newest>
[Filter ▾]  [ collapsible FilterBar ]
<toolbar: N of M trades · Net ±$ · Export CSV · Columns>
┌ table (checkbox │ DATE │ SYMBOL │ SIDE │ QTY │ ENTRY │ EXIT │ P&L │ P&L % │
│        STRATEGY │ STATUS │ ACTIONS) ┐   ← min-w 720px, overflow-x-auto
└ pagination ─────────────────────────┘
```

- Search (`aria-label="Search trades"`, placeholder "Search symbol, strategy, or
  notes…") sits in the page header and filters real trade data. It is deliberately
  **not** in the global header (Phase 1 §13) and **not** on the Journal.
- The filter row is collapsed behind a `Filter` toggle that shows an active-count
  badge; the shared `FilterBar` expands inside the Trade Logs container.
- Wide tables scroll inside their own container (`overflow-x-auto` + `min-w-[720px]`).
  At `<md` a `TradeCard` list replaces the table. The page itself never overflows.
- Journal's first tab was renamed **Notes → Entries**; its table chrome moved to
  Trade Logs. `TradeCard`'s icon buttons were reduced from `rounded-lg` to
  `rounded-md` to keep the 8px control radius.

**§2/§3 Navigation.** Trade Logs is a MAIN item (Dashboard, Journal, Calendar,
Trade Logs). It inherits the Phase 1 sidebar behaviour unchanged: filled icon +
tinted background + coloured label when active (`aria-current="page"`), outline
icons when inactive, `hover:bg-gray-100` on hover, and no underline anywhere.

**§5 Dashboard → Trade Logs.** The Dashboard ALL TRADES section's
`See More Trades` action navigates to `/trade-logs` — not Journal, not a modal.

### Dashboard (Phase 2 — FreeTradeJournal reference)

Structure and density follow `Free Trade Reference_pack/02_Dashboard/`. nativJournal
branding, colours, data and routes are unchanged.

**Top area (§1/§2).** No Search Trade, Filter, Date Range, Default Portfolio or
account text anywhere on the dashboard. The global header's top-right is
Notification + Theme only (Phase 1). The dashboard toolbar keeps a single action —
Log Trade — because Phase 1 §14 routes Log Trade through it. The former "All
trades" shortcut was removed; §6 now provides that destination.

**Layout order**

```
[gradient wash]
[Log Trade]                     (page action, right aligned)
row 1  [ Account balance chart  (2 cols) ] [ stat cards 2x2 ]
row 2  [ Profit Goal            (2 cols) ] [ Key Reminders ]   <- §9 aligned
[ Calendar — full width ]
[ ALL TRADES  — full width ]
```

- **§4** Recent Trades is removed and nothing replaces it in the grid.
- **§9** `GOAL_CARD_HEIGHT` (`h-[320px]`) lives in `SectionCard` and is imported by
  both `ProfitGoalPanel` and `RemindersPanel`, so the two cards are pixel-identical
  and their top/bottom edges align. Both must sit in the same grid row to achieve
  this — the goal panel is therefore a direct grid child spanning 2 columns.
- **§8** The goal visualisation takes the card's leftover height
  (`flex-1 min-h-[56px]`), measured at 96px with a goal set, instead of the previous
  36px strip. The card height itself is unchanged by content.
- **§7** `RemindersPanel` keeps a fixed height; its `<ul>` is the internal scroll
  region (`flex-1 overflow-y-auto`) and the card never scrolls, so adding reminders
  does not change the grid height.
- **§5** `MiniCalendar` spans the full content width. Its header keeps
  `[prev] [month] [next]` grouped on the left and `View Full Calendar` on the
  right, navigating to the existing `/calendar` route.
- **§6** `AllTrades` is a full-width section listing the most recent trades with a
  `See More Trades` action that navigates to `/trade-logs` — never `/journal`.
- **§3 Gradient.** Two stacked, top-anchored radial washes expressed with the
  primary blue: a wide ellipse (`140% 120% at 50% 0%`) fading to fully transparent
  by ~78%, plus a tighter core (`90% 100% at 50% 0%`) that stops a hard band
  forming at the top edge. Height is clamped (`260 / 340 / 400px` at
  base / `sm` / `lg`) so mobile does not get a tall wash. Opacity `0.22` and
  `0.14`, `pointer-events-none`, `-z-10` inside an `isolate` wrapper.
- **§10/§11 Radius + density.** Section containers are `rounded-lg` (12px), stat
  cards `rounded-lg`, range pills and controls `rounded-md` (8px), bars/pills
  `rounded-full`. Nothing on the dashboard is `rounded-xl`/`2xl` any more. Labels
  moved to `text-[11px]`/`text-xs`, card headings to `text-[15px]`, and stat
  padding to `p-3.5` for a denser grid.

### Log Trade Overlay
Log Trade is an **overlay**, not a route. It opens over whatever screen is
active, so the user never lands on an empty page and never loses their place.

- **Entry points:** sidebar "Log trade" button and the Dashboard toolbar "Log
  Trade" button. Both call `openLogTrade(tab)` from `useTradeStore` and change no
  route. `/log-trade` remains supported for direct links — it opens the overlay
  and renders nothing behind it.
- **State:** `logTradeOpen`, `logTradeTab` in the single central
  `useTradeStore`. There is no second store. The overlay is mounted once in
  `components/Layout.tsx`.
- **Three top-level tabs** (`role="tablist"`, `aria-label="Log Trade methods"`):
  Manual Entry · Imports · Broker / Exchange Sync. Tab chrome is
  `rounded-md border px-3 py-2 text-sm font-medium`; active state
  `border-primary-600 bg-primary-600/15 text-primary-400`, inactive
  `border-transparent text-gray-600 hover:bg-gray-200`.
- **Imports sub-flows** (`aria-label="Import methods"`): CSV File Import and
  Chart Screenshot Import. Both flows accept `embedded`/`onExit` so the overlay
  hosts them without their page headers, and their Cancel/Back actions close the
  overlay instead of routing away.
- **Geometry:** centered, `max-h-[90vh]`, `max-w-3xl` for Manual Entry and
  `max-w-2xl` for Imports/Broker, full-bleed on small screens with
  `sm:rounded-lg`. Scrim `bg-black/50`; panel
  `border border-gray-200 bg-elevated` + `shadow-lg`; `scaleIn 150ms` (panel) /
  `fadeIn 150ms` (scrim). Esc, scrim click and X all close; body scroll is
  locked while open.
- The legacy deep links `/log-trade/csv-import`, `/log-trade/screenshot-import`,
  `/log-trade/broker-sync`, `/log-trade/:methodId` and `/add-trade` still work as
  standalone pages.

### Manual Entry
- **Instrument** (`Part 8`) is a searchable combobox, not a free-text field:
  `InstrumentPicker` with a static catalog in `src/data/instruments.ts`
  (Forex Majors, Forex Crosses, Metals, Crypto, Indices, Commodities).
  Symbols already in the journal but absent from the catalog appear under a
  trailing **Your journal** group so no existing trade becomes unpickable.
  Typing filters by symbol *or* label; `Enter` selects the highlighted row, or
  falls back to the raw query upper-cased so an uncatalogued symbol is still
  enterable verbatim. Arrow keys move, `Escape` closes. The stored symbol is
  never normalised — C6 requires the exact visible symbol to survive.
- **Confidence** (`Part 14`) is a 10-dot control
  (`addtrade/ConfidenceDots.tsx`, `role="slider"` + `aria-valuenow`) replacing the
  dual-handle slider. Dot *N* maps to the 10%-wide band `[N*10-10, N*10]`, so the
  persisted `[min, max]` shape is unchanged and no data migration is needed.
  Arrow keys adjust, `Home`/`End` jump, `Backspace`/`Delete` clears.
- **Review** (`Part 15`): `NotesEditor` supplies the only "Notes" label (the
  duplicate outer label was removed). "Save as preset" is a secondary action
  above the Cancel / Save Trade row.
- **Presets** (`Part 16`): `presets`, `savePreset`, `deletePreset` live in
  `useTradeStore` and persist to `nativjournal:manualPresets`. Multiple presets
  are supported and each has Apply + Delete in the bar above the form. A preset
  stores **only** reusable setup fields (strategy, timeframe, bias, entry
  situation, planned R:R, confidence level, tags, mistakes, take-again) — never
  the per-trade facts (pair, entry, exit, size, date, notes, screenshots).

### Broker / Exchange Library (Broker Sync — brokers step)
- Data: `src/lib/brokers.ts` `BROKER_LIBRARY` — 4 simulated demo brokers + real platforms from the NexxTrades reference (direct integrations, MetaTrader 4/5 platforms, MT4/MT5 brokers). `connection: 'simulated' | 'unavailable'`; unavailable brokers can never complete a connection.
- Search: `input[aria-label="Search brokers"]` filters on name / markets / category; empty result reuses `EmptyState` ("No brokers found matching …" + Clear search).
- Card grid (reference pattern): `grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`, `gap-4 md:g-8`; card `rounded-lg border border-gray-200 bg-panel p-6 md:p-7 flex items-center justify-between gap-4`, hover `hover:border-primary-600/40 hover:shadow-lg`, selected `border-primary-600/60 bg-primary-600/10` + check badge `-right-2 -top-2`.
- Card content: title left `text-lg md:text-xl font-semibold leading-tight mb-3` + connection badge row (Demo = filled `bg-primary-600/15 text-primary-400`; Not connected = outline `border-line text-gray-500`); logo right `h-16 w-16 md:h-[72px] md:w-[72px] rounded object-contain` (`BrokerLogo`: real logo where a verified asset exists, clean monogram tile fallback — never a random icon).
- Not-connected state: selecting an unavailable broker marks the card (`aria-pressed`) and shows an honest panel — logo, name, "Not connected" badge, "isn't implemented yet" copy, disabled Connect, "Back to brokers". No connection is ever faked.
- Demo brokers keep the simulated flow (connecting → accounts → range → fetching → review → importing → success/error) unchanged.

### Dropdowns / Popovers
- `absolute rounded-xl border-line bg-elevated shadow-xl py-1`, `scaleIn 150ms`.
- Items: `px-3 py-2 text-sm`, hover wash, selected shows `Check text-primary-400`.
- Close on outside mousedown + Escape; `aria-expanded`, `role="listbox/option"` where appropriate.

### Tabs
- Container `w-fit rounded-lg bg-elevated p-1`; tab `rounded-md px-4 py-1.5 text-sm font-medium`.
- Active: `bg-primary-600/40 text-primary-400`; inactive `text-gray-600 hover:text-gray-900`.

### Tables
- Container `rounded-xl border border-gray-200 bg-panel overflow-hidden`.
- Header row: `text-xs text-gray-500`, sortable with direction indicator; body `text-sm`.
- Row hover wash; selected rows tinted; `Qty` is the Quantity column header (short label).
- Toolbar: count text, page-size select, Columns popover, Export CSV.
- Pagination footer; mobile falls back to cards (`md:hidden`).

### Navigation / App Shell (Phase 1 — FreeTradeJournal reference)

Structure and behaviour follow `Free Trade Reference_pack/01_Sidebar/`. Branding,
logo, colours and product naming are nativJournal's own.

**Information architecture**

```
nativJournal                    (app identity / profile-menu trigger)
[Default Portfolio selector]
------------------------------------------                      <- subtle divider
Main
  Dashboard · Journal · Calendar · Trade Logs
Tools
  Goals · Trade Insights · Position Calculator
Account
  Portfolio · Alerts
------------------------------------------                      <- subtle divider
[avatar] Alex Trader / email                                        <- pinned bottom
```

- **Sidebar surface (§1 correction):** the rail paints `bg-sidebar`, which is
  `#1C1E23` in the dark theme (`#F4F5F7` in light). It is deliberately distinct
  from the page background so the rail reads as its own surface. Token declared in
  both `src/styles/tokens.css` and `src/styles/index.css`.
- **Collapse control (§2 correction):** there is exactly one, and it lives in the
  **header/breadcrumb area** (`Header.tsx`), immediately left of the breadcrumb —
  matching the reference. The sidebar rail renders **no** collapse control in
  either state.
- Collapsed (`w-[68px]`): the app identity collapses to the `N` mark alone;
  labels, category headings, portfolio text and user text are hidden, icons stay
  centred and aligned, each link keeps a `title` (plus `ui/Tooltip`) for its name,
  and the avatar remains at the bottom.
- Expanded (`w-60`): app name, portfolio selector, divider, category headings,
  labels and the profile block are all visible. `Layout` offsets are `lg:ml-60` /
  `lg:ml-[68px]`.
- **Typography:** nav rows are `text-[13px] font-normal` (active `font-medium`) —
  smaller and lighter than the pre-Phase-1 `text-sm font-medium`.
- **Active state (§9/§10):** filled icon (`fill="currentColor"`,
  `fill-opacity="0.18"`) + `text-primary-400` on `bg-primary-600/12`. Inactive rows
  keep outline icons (`fill="none"`). No underline anywhere, active or hover.
- **Hover:** `hover:bg-gray-100` + `hover:text-gray-900`, no border change, so
  there is no layout shift. `aria-current="page"` marks the active row.
- **Row metrics:** `px-3 py-2`, `gap-3`, `rounded-lg` (12px). Row *links* follow
  the reference pill treatment; the sidebar's *buttons* (app name, profile) stay
  at the 8px control radius.
- Portfolio and Alerts are kept reachable in an extra **Account** group — removing
  them would orphan two working screens.

**Header (Phase 1 §13)**

The global header carries a breadcrumb (`Home > <page>`) on the left and exactly
two controls on the right: **Notification** then **Theme**. Search, Filter, Date
Range and the duplicate portfolio selector were removed from the header; the
Journal owns its own search and filters, and the Dashboard keeps its range pills.
The profile menu moved out of the header into the sidebar app-name menu
(Profile / Settings / Sign out), which closes on outside click and Escape.

**Log Trade (§14)**

The sidebar Log Trade entry was removed. Log Trade itself is untouched: it opens
as an overlay from the Dashboard action and from `/log-trade`.

**Trade Logs (§2)**

`/trade-logs` renders the existing Journal screen. nativJournal has no separate
trade-log page yet (its Journal "Notes" view is already the trade table), so the
route reuses that component rather than building new content. Path-based active
state keeps Journal and Trade Logs from ever both being active.

- Sidebar: `w-64` (collapsed `72px`), `bg-panel`, active item = white pill with dark text (`text-[#131315]`), inactive `text-gray-600`.
- Header: `h-16 border-b border-gray-200 bg-panel px-4 lg:px-6`.
- Shell controls (left): Portfolio pill (blue dot + `ChevronsUpDown`), Filter pill (funnel icon + count badge), Date Range pill (calendar icon + active dot). Only the portfolio pill shows on Alerts/Settings.
- Active shell filters: badge count on Filter pill + `ShellFilterBanner` (`border-primary-600/40 bg-primary-600/10`) above view content with a Clear action.

### Toasts / Notifications
- Global `ToastProvider`; success variant for trade added/updated/duplicated; header bell with unread badge and dropdown (mark read, mark all, clear).

### Empty / Loading / Error
- `TradesEmptyState` (no trades vs. filtered-empty variants), `SkeletonTable`, `ErrorState` with retry.

## Responsive Behavior

Breakpoints: sm 640, md 768, lg 1024, xl 1280, 2xl 1536.
- Sidebar collapses to icon rail on demand; mobile uses overlay menu (hamburger in header).
- Header search hidden below `sm`; Filter/Date Range pill labels hidden below `sm` (icon-only).
- Journal table → cards below `md`; page-size/columns/export wrap.
- Filter modal grids collapse to single column; Date Range modal stacks presets above calendar.
- Modals: `p-4` inset with `max-h-[90–92vh]` scroll; form modal `max-w-2xl w-full`.

## Pre-C6 Corrections (reference parity)

- Sidebar: no drawn right-edge line (reference separates sidebar/content by background tone only) — aside `bg-[#0E0E10]`, no `border-r`; active item `bg-elevated text-gray-900` (subtle, not white); mobile menu overlay `bg-black/50`.
- Dashboard chart: reference zigzag character — `Line type="linear"` (no area fill, no grid); y-axis full money format (`$20,000`), x-axis `MMM d`; chart card has range `Select` + `Custom` button (opens Date Range modal).
- Dashboard toolbar: `All trades` uses the outline control pattern (`Button variant="default"`), not filled primary; navigates to `/journal`.
- Inputs / selects: visible border via the global `border-line` token (`#26262F`) instead of the near-invisible one-off `#111113` (shared `ui/Input`, `ui/Select` + page-level inputs).
- `AccountHero.tsx` (old Total Balance hero) deleted — dead code since the C2 correction; the hero stays removed per the approved Dashboard design.

## Screenshot Import — Extraction Accuracy (Phase C6)

The screenshot is the source of truth. The extractor never invents a value and
never guesses: any field it cannot read confidently comes back as `null`.

### Pipeline

`image file → data URL (no resampling) → POST /api/extract-trade → OpenRouter
vision model → strict JSON parse → normalization → validation → review state`

- No client-side preprocessing or re-encoding — the original uploaded PNG is
  sent untouched, so no resampling step can alter digits the model reads.
- `server.mjs` parser accepts **only** a JSON object (bare or ```-fenced). A
  balanced-brace scan over surrounding prose was removed because it could splice
  unrelated numbers into the result. Prose/refusal output returns the controlled
  `INVALID_RESPONSE` state instead of a partial guess. A JSON **array** is also
  rejected — it is valid JSON but not an extraction.
- Review state preserves `null` for `pair`, `direction`, `entry`, `timeframe`
  (no more `UNKNOWN`, `0`, `buy`, `H1` fallbacks). `tradeDate` and
  `positionSize` map to the date and quantity fields. Quantity is **never**
  defaulted to `1` when the screenshot does not show a size — the user supplies it.
- Image handling is deliberately minimal: the uploaded bytes are forwarded as-is.
  No resize, no re-encode, no JPEG conversion, so nothing can degrade the digits
  or the ticker. Oversized files are refused (>5 MB client, >8 MB body) rather
  than shrunk.

### Extracted fields

`symbol`, `direction`, `entry`, `stopLoss`, `takeProfit`, `currentPrice`, `exit`,
`timeframe`, `tradeDate`, `positionSize`, `orderType`, `riskReward`,
`riskAmount`, `rewardAmount`, `pnl`, `notes`, `confidence`,
`extractionWarnings`. Every one is `value | null` — the schema uses no `0`,
`0.0` or `"unknown"` placeholders.

### Source-of-truth rules

- **The visible instrument is returned verbatim.** `EURUSD` → `EURUSD`,
  `XAUUSD` → `XAUUSD`, `NAS100`/`US30` intact; a separator shown in the image
  (`EUR/USD`) is kept. No separator is ever inserted or removed, and a specific
  ticker is never replaced by a generic label (`GOLD`, `FOREX`, `BTC`). The trade
  schema stores plain tickers (`AAPL`, `SPY`), so this is also the internal
  convention.
- **Four prices are distinct**: entry, stop loss, take profit and the live
  `currentPrice`. A TradingView position tool's labelled Entry / Stop / Target
  win over the current price, candle closes and any estimate.
- `LONG`/`BUY` and `SHORT`/`SELL` are exact synonyms and map deterministically;
  anything else is `null` rather than guessed.
- Price precision is preserved end to end — see `formatPrice` below.
- A value absent from the image is `null` plus a warning naming the field.

### Validation (warn, never silently correct)

`src/lib/extractionValidation.js` (`validateExtraction`, `normalizeSymbol`,
`maxDecimalsFor`), mirrored inline in `server.mjs`. Detects:

- SL/TP on the wrong side of entry for the reported direction
- **current price substituted for entry/SL/TP** (identical values)
- duplicate prices (entry === SL, etc.)
- non-positive or implausibly large prices
- decimal precision above the instrument class maximum
- R:R inconsistent with entry/SL/TP, or with the visible risk/reward amounts
- unrecognized order type; malformed symbol; missing direction

Validation **never rearranges numbers to make a trade valid** — that would
fabricate data. Failures surface in a yellow `role="alert"` "Review required"
banner; confirm is blocked while values contradict the selected direction. A value
the user edits always overrides the AI value.

### Review gate

Fields the model could not read are marked in place — "Not visible in the
screenshot — enter it to continue" — so uncertainty is never hidden behind a
plausible default. Read-only context that *was* extracted (current price, R:R,
cash risk/reward, order type) is shown in an "Also read from the screenshot"
panel beside the form.

### Trailing-digit accuracy (Phase C6.1)

A misread final digit (`2654.37` → `2654.3`) is not a formatting problem and is
not fixed by telling the model to try harder. Two mechanisms handle it:

1. **Short prompts.** Long, heavily-negative instruction blocks provoked refusals
   and prose from the routed free model, costing wasted calls. The extraction
   prompt is kept compact; the retry prompt is shorter still.
2. **Written-digit evidence + targeted re-read.** `JSON.parse` turns `1.16580`
   into `1.1658`, destroying the evidence that five decimals were written.
   `readPriceLiterals` recovers the digits the model actually emitted, and
   `priceAmbiguity` flags a re-read only when the position levels came back with
   *mixed* decimal precision — the same widget prints all of them, so
   `1.17452 / 1.17890 / 1.1659` means one was truncated. This is a verification
   trigger, never a verdict, and never a user-facing warning.

The re-read is a **targeted crop**: `buildPriceRegionCrop` takes the right-hand
region (where TradingView anchors the measurement tool and price axis) and
upscales it to ~1400px, sent once to `/api/verify-trade-prices` with the minimal
`VERIFY_PROMPT`.

`mergeVerifiedPrices` applies a verified number only when the crop established a
*different* value **and** the result still satisfies LONG `SL<entry<TP` /
SHORT `SL>entry>TP`. Digits are never padded: an incoherent re-read is rolled
back and reported for review, and a `null` from verification leaves the primary
value in place with a "could not confirm" note.

### Extraction call budget (§17)

| Situation | Upstream calls |
|---|---|
| Normal screenshot | 1 |
| Unusable response (empty / prose / malformed / array / refusal) | 1 + **1** retry, short prompt, then fail safely |
| Transient provider fault | shares the same single retry |
| Precision ambiguity | +1 targeted crop verification |

One retry is the hard ceiling per user action and the budget is **shared**, so it
can never compound. Quota, auth and malformed-request errors never retry.
Verification is a single attempt with no retry, and failure returns
`ok:false` with `verification:null` — never a fabricated value.

### Quantity may be fractional (§7)

`Trade.quantity` is a plain `number`; FX lot sizes (0.25 / 0.5 / 1.5) must
survive every path. Screenshot import previously applied `Math.round`, silently
turning 0.5 lots into 1 and corrupting every downstream P&L and risk figure; it
now stores the user's value as typed, with `step="any"`. All P&L maths is
`round2(diff * quantity)` — the money result is rounded to cents, never the size.
Rounding only the result is correct: a fractional size is not an error.

### Sub-dollar precision

`maxDecimalsFor` keeps a 2-decimal class cap for equities and crypto, but that cap
does not apply to sub-dollar instruments, which are conventionally quoted with up
to 5 decimals (`XRPUSD 0.12345`). Over-precise values are still flagged
(`BTCUSD 65432.505`, `AAPL 0.0012345`).

### Price formatting (`src/lib/formatPrice.ts`)

Trade prices are not money: `formatPrice(1.08542)` → `1.08542`, while
`formatPrice(185.5)` → `185.50`. Two decimals remain the default so equities and
indices are unchanged; extra decimals appear only when the stored value has them.
P&L, fees and balances keep using `toFixed(2)` — those are conventionally cents.

## Sidebar (Phase C7)

Measured against the reference recording (`01_dashboard/0000.jpg`, 1920×993) rather
than eyeballed.

- **No vertical rule.** The `aside` has no left/right border and no descendant draws
  a full-height vertical line. The reference's own edge is a single near-invisible
  pixel (`rgb(30,34,43)` on `rgb(22,25,30)`); nothing visible is drawn here.
- Width `w-64` (256px) expanded / `w-[72px]` collapsed; main content offset matches.
- `nav` inset `px-4`, so item boxes span 16–238px inside the 256px rail. Item inner
  padding `px-4`, icon `h-5 w-5`, `gap-2.5` (10px) to the label, `rounded-md` (8px —
  buttons take the `md` radius; `lg`/12px is reserved for cards).
- Item height 40px with `space-y-1` → 44px pitch, matching the reference cadence.
- **Active**: `border border-primary-600/60 bg-primary-600/10 text-primary-400` with a
  blue icon — the reference's violet accent box, in nativJournal blue.
- **Inactive**: transparent border (so activating causes no layout shift) with muted
  `text-gray-500`; hover raises background and text.
- `Log trade` is the one high-emphasis control: near-white border
  (`border-gray-100`), white semibold label, `py-3`.
- A `border-t` divider separates the main nav group from **Settings**, as in the
  reference (Dashboard → All trades → … → Goals → … → Settings → Help).
- **Goals** is a first-class nav item (`Target` icon) after Analytics, matching the
  reference's position; Settings sits below the divider.

## Goals (Phase C7)

One central model — `goals: ProfitGoal[]` in `useTradeStore` (persisted). No second
data model, and the Dashboard Profit Goal panel and the Goals page read and write the
same records through one shared form (`GoalFormModal`).

`ProfitGoal`: `id`, `title`, `type` (`fiat` | `percent`), `target`, `startBalance`,
`status` (`active` | `completed` | `archived`), `startDate`, `endDate`, `createdAt`,
`completedAt`. Helpers `goalTargetAmount`, `goalTargetLabel`, `goalProgress`,
`selectActiveGoal` keep progress math in one place.

- Exactly one goal is `active` at a time; creating or reopening one archives the
  previous, so the Goals page retains full history.
- The Dashboard panel shows the active goal's title, progress and target, plus a
  *View all goals* link. Create / edit / complete / delete on either surface are
  immediately reflected on the other — they are the same array.
- Legacy single `profitGoal` snapshots are migrated on load (`migrateGoals`) so an
  existing saved target is never lost.
- **Page**: `PageHeader` + *New goal*; grid `grid-cols-1 lg:grid-cols-2 xl:grid-cols-3
  gap-4 md:gap-6`. Cards use `Card` (`rounded-xl border border-gray-200 bg-panel`),
  the active card adds `border-primary-600/60`. Each card carries title, type, status
  badge, progress bar (`role="progressbar"`, clamped 0–100%), period, target amount
  and starting balance. Footer actions `Edit` / `Complete`·`Reopen` / `Delete`
  (delete behind a confirmation dialog) are pinned with `mt-auto` so footers align
  across cards.
- **Empty state**: shared `EmptyState` with a `Target` icon and a *Create your first
  goal* action.

## Motion

`--transition-fast 150ms`, `normal 200ms`, `slow 300ms`.
Keyframes: `fadeIn`, `scaleIn`, `slideUp`, `slideInRight/Left`, `shimmer`, `spin`, `pulse`.

## Reference Material

Current reference pack: `nativjournal_reference_pack/` (`FRAME_INDEX.md`,
`CODEX_INSTRUCTIONS.md`, `reference_recording.mov`, phase folders
`01_overview`–`06_settings_support`, `scene_frames/`). The legacy `reference/`
folder (Elforte real-estate screenshots) is obsolete and must be ignored.

### Wide data tables scroll horizontally (intentional)

The Journal trade table (`min-w-[860px]`) and the Settings tables scroll
horizontally inside their own `overflow-x-auto` container instead of collapsing
into mobile cards. Verified at 1440 / 1280 / 1024 / 768 / 390:

- page-level horizontal overflow is **0px** at every breakpoint,
- each scroll is contained in its own region and never widens the page,
- the Settings tab strip scrolls the same way on narrow screens, so no control is
  stranded outside the viewport,
- headers and rows stay aligned and every value remains reachable.

Data-dense trading tables are not reflowed into cards: the reference keeps them
as tables, and collapsing them would make the columns unreadable. Recorded here
so the behaviour reads as a decision rather than an oversight.

### Live-reference limitation (authenticated areas)

`https://nexxtrades.com/dashboard` redirects to `/auth` — the dashboard requires
a signed-in session. **Do not attempt to bypass authentication or add scraping
workarounds.** The supplied reference pack (and the frame measurements taken from
it, e.g. the C6.2 control-radius tracing) is the authoritative visual reference
for parity work. Only unauthenticated pages may be measured live, and those were:
the public auth page confirmed the 8px control radius used above.

## Logo

Blue rounded-square mark (`bg-primary-600`) with white "N"; wordmark "nativJournal".


---

## Phase 1 correction pass (sidebar, header, dropdowns)

Five fixes were applied on top of the shell above. Nothing in the dashboard,
Journal/Trade Logs, Log Trade or Position Calculator logic was altered.

### §1 Sidebar background
The rail uses a dedicated `bg-sidebar` token, `#1C1E23`, instead of `bg-panel`.
Verified identical in expanded and collapsed states at 1440/1280/1024/768/390.

### §2 Single collapse control in the header
Moved out of `Sidebar.tsx` into `Header.tsx`, placed on the breadcrumb row next to
the `Home` link. Previously there were two controls in the rail (expanded and
collapsed variants). There is now exactly one control in the whole app.

### §3 Breadcrumb Home navigation
`Home` was a non-interactive `<span>`. It is now a react-router `<Link to="/">`
(the canonical dashboard route) and navigates from every section. It is also
reachable by keyboard and closes the notification popover on activation.

### §4 Profile popup anchored to the top of the sidebar
The single account menu (Profile / Settings / Sign out) is anchored to the top of
the rail (`absolute top-3`) whichever control opened it — the app identity or the
bottom profile block. It is never drawn directly above the name. Its surface is
`bg-sidebar` and its items use explicit light text, because the app redefines
`--color-gray-*` as dark *surface* tokens (see below). Items carry
`role="menuitem"`.

### §5 Application-wide dark dropdowns
A native `<select>`'s popup is painted by the OS, so on macOS it renders white
with black text regardless of page styling. CSS cannot fix this, so **every**
native select was replaced:

- New shared control: `src/components/ui/DarkSelect.tsx` — a listbox with a dark
  `#1C1E23` surface, light option text, `#2B2F36` hover/active rows, groups, a
  `hint` slot, an `inline` mode for toolbars, and full keyboard support
  (Arrow/Home/End/Enter/Space/Escape/Tab) with outside-click dismissal.
- `src/components/ui/Select.tsx` keeps its original API, DOM `id`, and
  change-event contract but delegates to `DarkSelect`, so its 10 existing
  consumers became dark automatically.
- Migrated call sites: `Sidebar`, `PositionCalculator` (account currency),
  `NotesEditor` (text style), `RemindersPanel` (list), `BrokerSyncFlow`,
  `CsvImportFlow`, `ScreenshotImportFlow` (portfolio), plus `Alerts` via the
  shared `Select`.
- The two pre-existing custom dropdowns (`InstrumentPicker`,
  `calculator/SearchableSelect`) were restyled to match. They previously used
  light `bg-primary-50` active rows and `hover:bg-gray-200` on a dark surface.

**Token trap:** the app overrides `--color-gray-100..500` with dark *surface*
colours (`#1E1E26`–`#8B9098`), so the usual `text-gray-200` utility resolves to
near-black. Inside these always-dark menus, text must use explicit light values
(`text-[#E5E7EB]`, `text-[#9CA3AF]`) or `text-white`. This was the cause of
invisible option text during the correction.

### Verification
- `phase1_fix_test.mjs` — 25 checks: sidebar colour, single header collapse
  control, Home navigation, popup anchoring and contents, dropdown darkness,
  and overflow at all five widths.
- `phase1_dropdown_test.mjs` — 30 checks: every migrated dropdown opens, is dark,
  has light text, and is keyboard operable (CSV driven through a real upload to
  reach its review step).
- `tsc --noEmit` and `npm run build` pass. Existing suites updated only where they
  asserted the replaced structure (collapse control location, `<select>` APIs);
  no functional assertion was weakened.
