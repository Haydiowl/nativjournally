/**
 * Phase 5 — shared Trade Logs filter-menu styling.
 *
 * FilterDropdown and DateRangeDropdown render the same anchored portal panel
 * (search row, option list, radio indicator, hint counts). This module is the
 * single source for those class strings so a contrast/visibility fix applies
 * to every filter menu at once — no per-component copies to drift.
 *
 * Contrast contract (dark surface #1C1E23, verified by
 * `p5_dropdown_visibility_test.mjs`):
 *   - primary option text   #E5E7EB / #D1D5DB  ≥ 10:1  (readable WITHOUT hover)
 *   - secondary hint text   gray-400           ≥ 3:1   (visible, de-emphasised)
 *   - hover/focus feedback changes the BACKGROUND only — text stays light in
 *     every state, so nothing becomes visible solely on hover.
 */

/**
 * Trigger pill (FilterDropdown, DateRangeDropdown, clear-all).
 *
 * THE PHASE 5 BUG: the inactive pill used `text-gray-300`. The gray ramp is
 * theme-inverted (dark theme gray-300 = #33333E, light theme = #E4E4E7), so
 * the label was near-invisible on the bg-elevated pill in BOTH themes
 * (~1.2–1.3:1) and only became readable on hover (`hover:text-gray-900`).
 * gray-600 is the mid-ramp value that lands at ~7:1 on the elevated surface
 * in both themes, with hover keeping the strong gray-900 emphasis.
 */
export const MENU_TRIGGER_BASE =
  'flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-xs font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-50'
export const MENU_TRIGGER_ACTIVE =
  'border-primary-600/60 bg-primary-600/15 text-primary-300'
export const MENU_TRIGGER_IDLE =
  'border-line bg-elevated text-gray-600 hover:border-gray-400 hover:text-gray-900'

/** Portal panel surface — the nativJournal dark theme, in both app themes. */
export const MENU_PANEL =
  'overflow-hidden rounded-lg border border-gray-300/20 bg-[#1C1E23] shadow-xl'

export const MENU_SEARCH_ROW =
  'flex items-center gap-2 border-b border-gray-300/15 px-2.5 py-2'

/** Search field: clear focus indicator for keyboard users. */
export const MENU_SEARCH_INPUT =
  'w-full rounded-sm bg-transparent text-xs text-[#E5E7EB] placeholder-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/70'

export const MENU_LIST = 'max-h-64 overflow-y-auto overscroll-contain py-1'

/**
 * One option row. Text colour is ALWAYS light (selected or not); hover and
 * keyboard focus only adjust the background, so the label is never hidden
 * behind an interaction state.
 */
export const menuItemClass = (isActive: boolean): string =>
  [
    'flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs transition-colors',
    'hover:bg-[#2B2F36]',
    'focus:outline-none focus-visible:bg-[#2B2F36] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500/70',
    isActive ? 'text-[#E5E7EB]' : 'text-[#D1D5DB]',
  ].join(' ')

/** Radio-style indicator beside each option label. */
export const menuRadioClass = (isActive: boolean): string =>
  [
    'flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border',
    isActive ? 'border-primary-400 bg-primary-500/20' : 'border-gray-500',
  ].join(' ')

/** Right-aligned count, e.g. "14". */
export const MENU_HINT = 'ms-auto shrink-0 text-[11px] text-gray-400'

export const MENU_EMPTY = 'px-2.5 py-3 text-xs text-gray-400'

/* Date-range panel extras */
export const MENU_FOOTER = 'border-t border-gray-300/15 px-2.5 py-2.5'
export const MENU_FOOTER_LABEL = 'mb-1.5 text-[11px] font-medium text-gray-400'
export const MENU_DATE_INPUT =
  'h-8 min-w-0 flex-1 rounded-md border border-gray-300/25 bg-[#141619] px-2 text-[11px] text-[#E5E7EB] focus:border-primary-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/70'
export const MENU_DATE_SEPARATOR = 'text-[11px] text-gray-500'
export const MENU_DATE_CLEAR =
  'mt-2 inline-flex items-center gap-1 text-[11px] text-gray-400 transition-colors hover:text-gray-200'
