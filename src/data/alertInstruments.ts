import { FOREX_INSTRUMENTS } from '../lib/positionCalculator/forexInstruments'
import { FUTURES_CONTRACTS } from '../lib/positionCalculator/futuresContracts'
import { INSTRUMENTS } from '../data/instruments'

/**
 * Instrument options for alert alerts and other pickers (Phase 5 §4).
 *
 * Built from the registries that already exist rather than a new hand-written
 * list:
 *   - `FOREX_INSTRUMENTS`  (Position Calculator phase) — 24 pairs + 2 metals
 *   - `FUTURES_CONTRACTS`  (Position Calculator phase) — 24 contracts
 *   - `INSTRUMENTS`        (Manual Log Trade catalog)  — indices + crypto, plus
 *                            a few pairs/metals not in the calculator list
 *
 * Merged and de-duplicated by symbol so a pair is never offered twice, and
 * grouped the way `SearchableSelect` renders groups.
 */

const LABELS = new Map<string, string>()
for (const i of INSTRUMENTS) LABELS.set(i.symbol.toUpperCase(), i.label)

export interface InstrumentOption {
  value: string
  label: string
  group: string
  hint?: string
}

const build = (): InstrumentOption[] => {
  const seen = new Map<string, InstrumentOption>()

  const add = (symbol: string, group: string, hint?: string) => {
    const key = symbol.trim().toUpperCase()
    if (!key || seen.has(key)) return
    const desc = LABELS.get(key)
    seen.set(key, {
      value: key,
      // The symbol must always be visible — it is what the trader recognises.
      label: key,
      group,
      hint: [desc, hint].filter(Boolean).join(' · ') || undefined,
    })
  }

  for (const f of FOREX_INSTRUMENTS) {
    add(f.symbol, f.group === 'Metals' ? 'Metals' : 'Currency Pairs',
      f.group === 'Metals' ? `${f.unitsPerLot.toLocaleString()} oz/lot` : undefined)
  }
  for (const c of FUTURES_CONTRACTS) add(c.symbol, 'Futures', `${c.tickSize} tick`)
  for (const i of INSTRUMENTS) {
    add(i.symbol, i.category === 'Currency Pairs' ? 'Currency Pairs' : i.category, i.aliases)
  }

  // Stable group order, alphabetical within each group.
  const order = [
    'Currency Pairs',
    'Metals',
    'Futures',
    'Indices',
    'Crypto',
    'Deriv Synthetic Indices',
    'Commodities',
    'Stocks',
  ]
  return Array.from(seen.values()).sort((a, b) => {
    const ai = order.indexOf(a.group)
    const bi = order.indexOf(b.group)
    const d = (ai === -1 ? order.length : ai) - (bi === -1 ? order.length : bi)
    return d !== 0 ? d : a.value.localeCompare(b.value)
  })
}

export const INSTRUMENT_OPTIONS: InstrumentOption[] = build()

/** Symbols a user has already traded, so an alert can cover them too. */
export const extraSymbolOptions = (symbols: string[]): InstrumentOption[] =>
  Array.from(new Set(symbols.map(s => s.trim().toUpperCase()).filter(Boolean)))
    .filter(s => !INSTRUMENT_OPTIONS.some(o => o.value === s))
    .map(s => ({ value: s, label: s, group: 'Your trades' }))