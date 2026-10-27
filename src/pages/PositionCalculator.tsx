import React, { useMemo, useState } from 'react'
import { RotateCcw, AlertTriangle, Info, ChartNoAxesColumn } from 'lucide-react'
import { calculate, defaultInputs, validateInputs } from '../lib/positionCalculator/engine'
import { findForexInstrument } from '../lib/positionCalculator/forexInstruments'
import { findFuturesContract } from '../lib/positionCalculator/futuresContracts'
import { findCfdSpec, DERIV_SPECS_SOURCE } from '../lib/positionCalculator/derivSpecs'
import { RATE_SOURCE_LABEL, resolveRate, type RateOverrides } from '../lib/positionCalculator/rates'
import {
  currencySymbol,
  formatContracts,
  formatDistance,
  formatLots,
  formatMoney,
  formatPercent,
  formatRatio,
  formatSpecNumber,
  formatUnits,
  formatVolume,
} from '../lib/positionCalculator/format'
import type { CalculatorInputs, CurrencyCode, RiskMode } from '../lib/positionCalculator/types'
import { currencyLabel } from '../data/currencies'
import { SUPPORTED_CURRENCIES } from '../lib/positionCalculator/types'
import InstrumentPicker from '../components/logtrade/InstrumentPicker'
import { NumberField, Panel, Segmented } from '../components/calculator/CalcControls'
import DarkSelect from '../components/ui/DarkSelect'

const num = (raw: string, fallback = NaN): number => {
  const v = Number.parseFloat(raw)
  return Number.isFinite(v) ? v : fallback
}

/**
 * Position Calculator (Phase Final + Phase 2 instrument unification +
 * Correction Phase 5).
 *
 * Instrument selection is a category-tabbed picker over the centralized
 * catalog (`data/instruments.ts`), the same pattern as Log Trade. The
 * calculation family is derived from the selected instrument:
 *   - verified Forex pairs and metals → pips / lots (forex engine),
 *   - verified CME futures contracts → ticks / contracts (futures engine),
 *   - Deriv crypto and synthetic-index CFDs with published contract
 *     specifications → MT5 volume / underlying units (cfd engine; specs in
 *     `lib/positionCalculator/derivSpecs.ts`, sourced from Deriv's own
 *     pricing feed),
 *   - everything else → an explicit "specifications unavailable" state; no
 *     size is fabricated.
 *
 * All arithmetic lives in `src/lib/positionCalculator/engine.ts`.
 */
const CALC_CURRENCY_KEY = 'nativjournal:calcCurrency'

const loadCalcCurrency = (): CurrencyCode => {
  try {
    const raw = localStorage.getItem(CALC_CURRENCY_KEY)
    if (raw && (SUPPORTED_CURRENCIES as string[]).includes(raw)) return raw as CurrencyCode
  } catch {
    // Storage unavailable — fall through to USD.
  }
  return 'USD'
}

const PositionCalculator: React.FC = () => {
  const [inputs, setInputs] = useState<CalculatorInputs>(() => ({
    ...defaultInputs(),
    // Phase 2: the account currency persists across visits (validated against
    // the supported list; anything else falls back to USD).
    accountCurrency: loadCalcCurrency(),
  }))
  const [balanceRaw, setBalanceRaw] = useState('10000')
  const [riskRaw, setRiskRaw] = useState('1')
  const [fixedRaw, setFixedRaw] = useState('100')
  const [stopRaw, setStopRaw] = useState('20')
  const [tpRaw, setTpRaw] = useState('')
  // Manual FX overrides, keyed "FROMTO" (e.g. USDEUR). Empty = use the
  // clearly-labelled static reference table.
  const [rateOverrides, setRateOverrides] = useState<RateOverrides>({})

  const patch = (p: Partial<CalculatorInputs>) => setInputs(prev => ({ ...prev, ...p }))

  // Persist the account currency only — balances and risk entries stay
  // session-local, exactly as before.
  React.useEffect(() => {
    try {
      localStorage.setItem(CALC_CURRENCY_KEY, inputs.accountCurrency)
    } catch {
      // Storage unavailable — the selection lasts for this session only.
    }
  }, [inputs.accountCurrency])

  // Which calculation family the selected instrument supports, if any.
  const forexInstrument = findForexInstrument(inputs.symbol)
  const futuresContract = findFuturesContract(inputs.symbol)
  const cfdSpec = findCfdSpec(inputs.symbol)
  const calcKind: 'forex' | 'futures' | 'cfd' | null = forexInstrument
    ? 'forex'
    : futuresContract
      ? 'futures'
      : cfdSpec
        ? 'cfd'
        : null
  const isForex = calcKind === 'forex'
  const isCfd = calcKind === 'cfd'
  const ccy = inputs.accountCurrency

  // §30 — everything recalculates on change; there is no Calculate button.
  const issues = useMemo(() => validateInputs(inputs), [inputs])
  const issueFor = (field: keyof CalculatorInputs) => issues.find(i => i.field === field)?.message
  const result = calcKind !== null && issues.length === 0 ? calculate(inputs, rateOverrides) : null

  const onInstrumentChange = (symbol: string) => {
    const fu = findFuturesContract(symbol)
    const fx = findForexInstrument(symbol)
    const cfd = findCfdSpec(symbol)
    const mode = fu && !fx ? 'futures' : cfd && !fx ? 'cfd' : 'forex'
    patch({
      symbol,
      mode,
      stopUnit: mode === 'cfd' ? 'points' : 'ticks',
      takeProfit: null,
      stop: mode === 'forex' ? 20 : mode === 'futures' ? 40 : 100,
    })
    setStopRaw(mode === 'forex' ? '20' : mode === 'futures' ? '40' : '100')
    setTpRaw('')
  }

  const reset = () => {
    const d = defaultInputs()
    setInputs(d)
    setBalanceRaw('10000')
    setRiskRaw('1')
    setFixedRaw('100')
    setStopRaw('20')
    setTpRaw('')
    setRateOverrides({})
  }

  // Quote currency drives the conversion panel (§11) — Forex only.
  const quoteCcy = forexInstrument?.quote ?? 'USD'
  const needsConversion = isForex && quoteCcy !== ccy
  // Phase 2: evaluated from the rate itself (not the result) so a missing
  // rate still surfaces its limitation when the calculation returns null.
  const rateCheck = isForex ? resolveRate(quoteCcy, ccy, rateOverrides) : null
  const conversionUnavailable = !!rateCheck && (rateCheck.source === 'unavailable' || !Number.isFinite(rateCheck.rate))

  const stopLabel = isForex
    ? 'Stop loss (pips)'
    : isCfd
      ? inputs.stopUnit === 'points'
        ? 'Stop loss (points)'
        : 'Stop loss (ticks)'
      : 'Stop loss (ticks)'
  const tpLabel = isForex
    ? 'Take profit (pips)'
    : isCfd
      ? inputs.stopUnit === 'points'
        ? 'Take profit (points)'
        : 'Take profit (ticks)'
      : 'Take profit (ticks)'

  return (
    <div className="mx-auto max-w-[1400px]">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Position Calculator</h1>
          <p className="mt-0.5 text-[13px] text-gray-500">
            Size Forex, metals, futures, Deriv crypto and Deriv synthetic CFDs from your account size, risk and
            stop loss.
          </p>
        </div>
        <button
          type="button"
          onClick={reset}
          aria-label="Reset calculator"
          className="inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-elevated px-3 py-1.5 text-[13px] font-medium text-gray-700 transition-colors hover:bg-gray-200 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Reset
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)_300px]">
        {/* ── TRADE INPUTS ───────────────────────────── */}
        <Panel
          title="Trade inputs"
          className="h-fit"
        >
          <div className="space-y-3.5">
            <InstrumentPicker
              value={inputs.symbol}
              onChange={onInstrumentChange}
              searchScope="active-category"
            />

            {calcKind === 'forex' ? (
              <div>
                <label htmlFor="pc-currency" className="mb-1.5 block text-xs font-medium text-gray-600">
                  Account currency
                </label>
                <DarkSelect
                  id="pc-currency"
                  aria-label="Account currency"
                  value={ccy}
                  onChange={v => patch({ accountCurrency: v as CurrencyCode })}
                  options={SUPPORTED_CURRENCIES.map(c => ({ value: c, label: currencyLabel(c) }))}
                  className="text-[13px]"
                />
              </div>
            ) : calcKind === 'futures' ? (
              <p className="rounded-md border border-line bg-elevated px-3 py-2 text-[13px] text-gray-500">
                Account currency: <span className="font-medium text-gray-900">USD</span> — futures settle in US dollars.
              </p>
            ) : isCfd ? (
              <p className="rounded-md border border-line bg-elevated px-3 py-2 text-[13px] text-gray-500">
                Account currency: <span className="font-medium text-gray-900">USD</span> — Deriv CFD profit and loss
                settle in US dollars.
              </p>
            ) : (
              <p className="rounded-md border border-line bg-elevated px-3 py-2 text-[13px] text-gray-500">
                Verified contract specifications are required to calculate a position — see the note beside the
                results.
              </p>
            )}

            <NumberField
              id="pc-balance"
              label="Account balance"
              value={balanceRaw}
              step="any"
              min={0}
              onChange={v => { setBalanceRaw(v); patch({ accountBalance: num(v) }) }}
              error={issueFor('accountBalance')}
            />

            <Panel>
              <Segmented<RiskMode>
                label="Risk per trade"
                name="risk-mode"
                value={inputs.riskMode}
                onChange={v => patch({ riskMode: v })}
                options={[
                  { value: 'percent', label: '%' },
                  { value: 'fixed', label: 'Fixed' },
                ]}
              />
              <div className="mt-2">
                {inputs.riskMode === 'percent' ? (
                  <NumberField
                    id="pc-risk-pct"
                    label="Risk percent"
                    value={riskRaw}
                    min={0}
                    onChange={v => { setRiskRaw(v); patch({ riskPercent: num(v) }) }}
                    error={issueFor('riskPercent')}
                    hint="Percent of the account balance."
                  />
                ) : (
                  <NumberField
                    id="pc-risk-fixed"
                    label="Fixed risk"
                    value={fixedRaw}
                    min={0}
                    prefix={currencySymbol(ccy)}
                    onChange={v => { setFixedRaw(v); patch({ riskFixed: num(v) }) }}
                    error={issueFor('riskFixed')}
                    hint="A flat amount per trade."
                  />
                )}
              </div>
            </Panel>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <NumberField
                  id="pc-stop"
                  label={stopLabel}
                  value={stopRaw}
                  min={0}
                  onChange={v => { setStopRaw(v); patch({ stop: num(v) }) }}
                  error={issueFor('stop')}
                />
              </div>
              <div>
                <NumberField
                  id="pc-tp"
                  label={tpLabel}
                  value={tpRaw}
                  min={0}
                  placeholder="Optional"
                  onChange={v => { setTpRaw(v); patch({ takeProfit: v.trim() === '' ? null : num(v) }) }}
                  error={issueFor('takeProfit')}
                />
              </div>
            </div>

            {(calcKind === 'futures' || isCfd) && (
              <Panel>
                <Segmented
                  label="Stop measured in"
                  name="stop-unit"
                  value={inputs.stopUnit}
                  onChange={v => patch({ stopUnit: v })}
                  options={
                    calcKind === 'futures'
                      ? [
                          { value: 'ticks', label: 'Ticks' },
                          { value: 'points', label: 'Points' },
                        ]
                      : [
                          { value: 'points', label: 'Points' },
                          { value: 'ticks', label: 'Ticks' },
                        ]
                  }
                />
                {isCfd && (
                  <p className="mt-1.5 text-[11px] text-gray-500">
                    Points are price units (1.00). Ticks are{' '}
                    {cfdSpec ? formatSpecNumber(cfdSpec.pipSize) : '—'} each.
                  </p>
                )}
              </Panel>
            )}

            {/* §11 — conversion provenance is always visible. */}
            {needsConversion && (
              <div className="rounded-md border border-line bg-elevated p-2.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                  Currency conversion
                </p>
                <p className="mt-1 text-[11px] text-gray-500">
                  {quoteCcy} → {ccy}
                </p>
                <label htmlFor="pc-rate" className="mt-2 block text-[11px] font-medium text-gray-600">
                  Manual rate ({ccy} per {quoteCcy})
                </label>
                <input
                  id="pc-rate"
                  type="number"
                  step="any"
                  min={0}
                  inputMode="decimal"
                  aria-label={`Manual exchange rate ${quoteCcy} to ${ccy}`}
                  placeholder="Use reference rate"
                  value={rateOverrides[`${quoteCcy}${ccy}`] ?? ''}
                  onChange={e => {
                    const raw = e.target.value
                    setRateOverrides(prev => {
                      const next = { ...prev }
                      if (raw.trim() === '') delete next[`${quoteCcy}${ccy}`]
                      else next[`${quoteCcy}${ccy}`] = Number.parseFloat(raw)
                      return next
                    })
                  }}
                  className="mt-1 w-full rounded-md border border-line bg-panel px-2.5 py-1.5 text-[13px] text-gray-900 placeholder-gray-500 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                />
                <p className="mt-1.5 flex items-start gap-1 text-[11px] text-gray-500">
                  <Info className="mt-px h-3 w-3 shrink-0" aria-hidden="true" />
                  <span>
                    {rateOverrides[`${quoteCcy}${ccy}`]
                      ? `Using your manual rate (${RATE_SOURCE_LABEL.manual}).`
                      : `Using a ${RATE_SOURCE_LABEL.reference.toLowerCase()} — not a live quote.`}
                  </span>
                </p>
              </div>
            )}
          </div>
        </Panel>

        {/* ── RESULTS ──────────────────────────────── */}
        <div className="space-y-4">
          {calcKind === null ? (
            <Panel>
              <div className="flex flex-col items-center gap-2 py-10 text-center" role="status">
                <ChartNoAxesColumn className="h-5 w-5 text-gray-500" aria-hidden="true" />
                <p className="text-sm font-medium text-gray-900">
                  Specifications unavailable for {inputs.symbol}
                </p>
                <p className="max-w-sm text-[13px] text-gray-500">
                  The calculator sizes Forex and metals (pips), CME futures (ticks), and Deriv crypto and synthetic
                  CFDs whose contract specifications are published in Deriv&apos;s own specification data. No verified
                  sizing specifications are published for {inputs.symbol}, so no position size is shown rather than a
                  misleading one. It remains in the catalog so you can log trades against it. Check your broker or
                  platform for contract specs before trading.
                </p>
              </div>
            </Panel>
          ) : !result ? (
            <Panel>
              <div className="flex flex-col items-center gap-2 py-10 text-center" role="status">
                <AlertTriangle className="h-5 w-5 text-gray-500" aria-hidden="true" />
                <p className="text-sm font-medium text-gray-900">
                  {issues.length > 0 ? 'Fix the highlighted inputs to see a position size.' : 'Enter a stop loss to calculate.'}
                </p>
                <p className="max-w-sm text-[13px] text-gray-500">
                  {conversionUnavailable
                    ? 'No exchange rate is available for this currency pair. Enter a manual rate above.'
                    : 'Position size, risk levels and profit targets appear here as soon as the inputs are valid.'}
                </p>
              </div>
            </Panel>
          ) : result.kind === 'cfd' ? (
            <>
              <Panel>
                <p className="text-xs text-gray-500">
                  Position size — {result.spec.symbol} · {result.spec.derivName}
                </p>
                {result.belowMin ? (
                  <div className="mt-3 flex items-start gap-2 rounded-md border border-yellow-500/40 bg-yellow-500/10 p-3" role="status">
                    <AlertTriangle className="mt-px h-4 w-4 shrink-0 text-yellow-600" aria-hidden="true" />
                    <div>
                      <p className="text-[13px] font-medium text-gray-900">
                        No valid size — below the minimum volume
                      </p>
                      <p className="mt-0.5 text-[13px] text-gray-600">
                        The exact size is {formatVolume(result.rawVolume)} volume, below the published minimum of{' '}
                        {formatVolume(result.spec.volumeMin)} for {result.spec.symbol}. One minimum unit risks{' '}
                        {formatMoney(result.riskPerVolume, 'USD')} — more than your {formatMoney(result.targetRisk, 'USD')}{' '}
                        target. Widen the stop, raise the risk, or skip the trade.
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="mt-1 flex items-baseline gap-2">
                      <span className="text-4xl font-bold tabular-nums text-primary-400">
                        {formatVolume(result.volume)}
                      </span>
                      <span className="text-lg font-medium text-gray-900">volume (lots)</span>
                    </p>
                    <p className="mt-1 text-[13px] text-gray-500">
                      = {formatVolume(result.underlyingUnits)}{' '}
                      {result.spec.family === 'crypto'
                        ? `units of ${result.spec.symbol.replace('USD', '')}`
                        : 'underlying index units'}{' '}
                      (contract size {formatSpecNumber(result.spec.contractSize)})
                    </p>
                  </>
                )}
                <p className="mt-3 text-[13px] text-gray-600">
                  Risking {formatMoney(result.targetRisk, 'USD')} (
                  {inputs.riskMode === 'percent'
                    ? formatPercent(inputs.riskPercent)
                    : `$${result.targetRisk.toFixed(2)} fixed`}{' '}
                  of account) with a {formatDistance(result.stopPriceDistance)}-point stop on {result.spec.symbol}.
                </p>
              </Panel>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Panel title="Target risk">
                  <p className="text-lg font-bold tabular-nums text-gray-900">{formatMoney(result.targetRisk, 'USD')}</p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    {inputs.riskMode === 'percent' ? `${formatPercent(inputs.riskPercent)} of account` : 'Fixed amount'}
                  </p>
                </Panel>
                <Panel title="Actual risk at this size">
                  <p className="text-lg font-bold tabular-nums text-gray-900">{formatMoney(result.actualRisk, 'USD')}</p>
                  <p className="mt-0.5 text-xs text-gray-500">Rounded down, never above target</p>
                </Panel>
                <Panel title="Risk per 1.00 volume">
                  <p className="text-lg font-bold tabular-nums text-gray-900">
                    {formatMoney(result.riskPerVolume, 'USD')}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    At a {formatDistance(result.stopPriceDistance)}-point stop
                  </p>
                </Panel>
                <Panel title="Risk : reward">
                  <p className="text-lg font-bold tabular-nums text-gray-900">{formatRatio(result.riskReward)}</p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    {result.riskReward === null ? 'Add a take profit to see it' : 'Stop against target'}
                  </p>
                </Panel>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Panel title="Size at other risk levels">
                  <table className="w-full text-[13px]">
                    <caption className="sr-only">CFD volume at other risk percentages</caption>
                    <tbody>
                      {result.levels.map(row => {
                        const active = Math.abs(row.percent - inputs.riskPercent) < 1e-9
                        return (
                          <tr key={row.percent} className={active ? 'bg-primary-600/10' : undefined}>
                            <td className="py-1.5 text-gray-600">
                              {formatPercent(row.percent)} · {formatMoney(row.riskAmount, 'USD')}
                            </td>
                            <td
                              className={`py-1.5 text-right font-semibold tabular-nums ${
                                active ? 'text-primary-400' : 'text-gray-900'
                              }`}
                            >
                              {formatVolume(row.volume ?? 0)}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                  <p className="mt-2 text-[11px] text-gray-500">Same stop, different risk per trade.</p>
                </Panel>

                <Panel title="Profit targets">
                  <table className="w-full text-[13px]">
                    <caption className="sr-only">Profit at 1R, 2R and 3R</caption>
                    <tbody>
                      {result.targets.map(t => (
                        <tr key={t.rMultiple}>
                          <td className="py-1.5 text-gray-600">
                            {t.rMultiple}R · {formatDistance(t.distance)} points away
                          </td>
                          <td className="py-1.5 text-right font-semibold tabular-nums text-green-600">
                            +{formatMoney(t.profit, 'USD')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-2 text-[11px] text-gray-500">
                    What this position makes if the trade runs 1, 2 or 3 times your risk before stopping out.
                  </p>
                </Panel>
              </div>
            </>
          ) : result.kind === 'forex' ? (
            <>
              <Panel>
                <p className="text-xs text-gray-500">Position size — {result.instrument.symbol}</p>
                {result.lots === 0 ? (
                  <div className="mt-3 flex items-start gap-2 rounded-md border border-yellow-500/40 bg-yellow-500/10 p-3" role="status">
                    <AlertTriangle className="mt-px h-4 w-4 shrink-0 text-yellow-600" aria-hidden="true" />
                    <div>
                      <p className="text-[13px] font-medium text-gray-900">
                        Rounded down to 0.00 lots
                      </p>
                      <p className="mt-0.5 text-[13px] text-gray-600">
                        The exact size is {formatLots(result.rawLots)} lots, below the smallest tradable
                        increment of {formatLots(result.instrument.lotIncrement)} for {result.instrument.symbol}. Widen
                        the risk or tighten the stop.
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="mt-1 flex items-baseline gap-2">
                      <span className="text-4xl font-bold tabular-nums text-primary-400">
                        {formatLots(result.lots)}
                      </span>
                      <span className="text-lg font-medium text-gray-900">lots</span>
                    </p>
                    <p className="mt-1 text-[13px] text-gray-500">
                      = {formatLots(result.miniLots)} mini lots · {formatLots(result.microLots)} micro lots ·{' '}
                      {formatUnits(result.units)} units
                    </p>
                  </>
                )}
                <p className="mt-3 text-[13px] text-gray-600">
                  Risking {formatMoney(result.targetRisk, ccy)} (
                  {inputs.riskMode === 'percent'
                    ? formatPercent(inputs.riskPercent)
                    : `${currencySymbol(ccy)}${result.targetRisk.toFixed(2)} fixed`}{' '}
                  of account) with a {formatDistance(inputs.stop)} pip stop on {result.instrument.symbol}.
                </p>
              </Panel>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Panel title="Target risk">
                  <p className="text-lg font-bold tabular-nums text-gray-900">{formatMoney(result.targetRisk, ccy)}</p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    {inputs.riskMode === 'percent'
                      ? `${formatPercent(inputs.riskPercent)} of account`
                      : 'Fixed amount'}
                  </p>
                </Panel>
                <Panel title="Actual risk at this size">
                  <p className="text-lg font-bold tabular-nums text-gray-900">{formatMoney(result.actualRisk, ccy)}</p>
                  <p className="mt-0.5 text-xs text-gray-500">Rounded down, never above target</p>
                </Panel>
                <Panel title="Pip value at this size">
                  <p className="text-lg font-bold tabular-nums text-gray-900">
                    {formatMoney(result.pipValueAtSize, ccy)}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    {result.pipValuePerLot !== null
                      ? `${formatMoney(result.pipValuePerLot, ccy)} per standard lot`
                      : 'Unavailable'}
                  </p>
                </Panel>
                <Panel title="Risk : reward">
                  <p className="text-lg font-bold tabular-nums text-gray-900">{formatRatio(result.riskReward)}</p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    {result.riskReward === null ? 'Add a take profit to see it' : 'Stop against target'}
                  </p>
                </Panel>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Panel title="Size at other risk levels">
                  <table className="w-full text-[13px]">
                    <caption className="sr-only">Position size at other risk percentages</caption>
                    <tbody>
                      {result.levels.map(row => {
                        const active = Math.abs(row.percent - inputs.riskPercent) < 1e-9
                        return (
                          <tr key={row.percent} className={active ? 'bg-primary-600/10' : undefined}>
                            <td className="py-1.5 text-gray-600">
                              {formatPercent(row.percent)} · {formatMoney(row.riskAmount, ccy)}
                            </td>
                            <td
                              className={`py-1.5 text-right font-semibold tabular-nums ${
                                active ? 'text-primary-400' : 'text-gray-900'
                              }`}
                            >
                              {formatLots(row.lots ?? 0)} lots
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                  <p className="mt-2 text-[11px] text-gray-500">Same stop, different risk per trade.</p>
                </Panel>

                <Panel title="Profit targets">
                  <table className="w-full text-[13px]">
                    <caption className="sr-only">Profit at 1R, 2R and 3R</caption>
                    <tbody>
                      {result.targets.map(t => (
                        <tr key={t.rMultiple}>
                          <td className="py-1.5 text-gray-600">
                            {t.rMultiple}R · {formatDistance(t.distance)} pips away
                          </td>
                          <td className="py-1.5 text-right font-semibold tabular-nums text-green-600">
                            +{formatMoney(t.profit, ccy)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-2 text-[11px] text-gray-500">
                    What this position makes if the trade runs 1, 2 or 3 times your risk before stopping out.
                  </p>
                </Panel>
              </div>
            </>
          ) : (
            <>
              <Panel>
                <p className="text-xs text-gray-500">
                  Position size — {result.contract.symbol} · {result.contract.name}
                </p>
                {result.contracts === 0 ? (
                  <div className="mt-3 flex items-start gap-2 rounded-md border border-yellow-500/40 bg-yellow-500/10 p-3" role="status">
                    <AlertTriangle className="mt-px h-4 w-4 shrink-0 text-yellow-600" aria-hidden="true" />
                    <div>
                      <p className="text-[13px] font-medium text-gray-900">Rounded down to 0 contracts</p>
                      <p className="mt-0.5 text-[13px] text-gray-600">
                        The exact size is {formatLots(result.rawContracts)} contracts, below one whole contract.
                        Widen the risk or tighten the stop.
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="mt-1 flex items-baseline gap-2">
                    <span className="text-4xl font-bold tabular-nums text-primary-400">
                      {formatContracts(result.contracts)}
                    </span>
                    <span className="text-lg font-medium text-gray-900">
                      {result.contracts === 1 ? 'contract' : 'contracts'}
                    </span>
                  </p>
                )}
                <p className="mt-3 text-[13px] text-gray-600">
                  Risking {formatMoney(result.targetRisk, 'USD')} (
                  {inputs.riskMode === 'percent'
                    ? formatPercent(inputs.riskPercent)
                    : `$${result.targetRisk.toFixed(2)} fixed`}{' '}
                  of account) with a {formatDistance(result.stopTicks)}-tick stop on {result.contract.symbol}.
                </p>
              </Panel>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Panel title="Target risk">
                  <p className="text-lg font-bold tabular-nums text-gray-900">{formatMoney(result.targetRisk, 'USD')}</p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    {inputs.riskMode === 'percent' ? `${formatPercent(inputs.riskPercent)} of account` : 'Fixed amount'}
                  </p>
                </Panel>
                <Panel title="Actual risk at this size">
                  <p className="text-lg font-bold tabular-nums text-gray-900">{formatMoney(result.actualRisk, 'USD')}</p>
                  <p className="mt-0.5 text-xs text-gray-500">Rounded down, never above target</p>
                </Panel>
                <Panel title="Risk per contract">
                  <p className="text-lg font-bold tabular-nums text-gray-900">
                    {formatMoney(result.riskPerContract, 'USD')}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    {formatDistance(result.stopTicks)} ticks stop
                  </p>
                </Panel>
                <Panel title="Risk : reward">
                  <p className="text-lg font-bold tabular-nums text-gray-900">{formatRatio(result.riskReward)}</p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    {result.riskReward === null ? 'Add a take profit to see it' : 'Stop against target'}
                  </p>
                </Panel>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Panel title="Size at other risk levels">
                  <table className="w-full text-[13px]">
                    <caption className="sr-only">Contract size at other risk percentages</caption>
                    <tbody>
                      {result.levels.map(row => {
                        const active = Math.abs(row.percent - inputs.riskPercent) < 1e-9
                        return (
                          <tr key={row.percent} className={active ? 'bg-primary-600/10' : undefined}>
                            <td className="py-1.5 text-gray-600">
                              {formatPercent(row.percent)} · {formatMoney(row.riskAmount, 'USD')}
                            </td>
                            <td
                              className={`py-1.5 text-right font-semibold tabular-nums ${
                                active ? 'text-primary-400' : 'text-gray-900'
                              }`}
                            >
                              {formatContracts(row.contracts ?? 0)}{' '}
                              {(row.contracts ?? 0) === 1 ? 'contract' : 'contracts'}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                  <p className="mt-2 text-[11px] text-gray-500">Same stop, different risk per trade.</p>
                </Panel>

                <Panel title="Profit targets">
                  <table className="w-full text-[13px]">
                    <caption className="sr-only">Profit at 1R, 2R and 3R</caption>
                    <tbody>
                      {result.targets.map(t => (
                        <tr key={t.rMultiple}>
                          <td className="py-1.5 text-gray-600">
                            {t.rMultiple}R · {formatDistance(t.distance)} ticks away
                          </td>
                          <td className="py-1.5 text-right font-semibold tabular-nums text-green-600">
                            +{formatMoney(t.profit, 'USD')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="mt-2 text-[11px] text-gray-500">
                    What this position makes if the trade runs 1, 2 or 3 times your risk before stopping out.
                  </p>
                </Panel>
              </div>
            </>
          )}
        </div>

        {/* ── SPECIFICATIONS ───────────────────────────────────────── */}
        <div className="space-y-4">
          <Panel title={`${inputs.symbol} specs`}>
            {calcKind === 'forex' && forexInstrument ? (
              <dl className="space-y-2 text-[13px]">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-gray-500">Pip size</dt>
                  <dd className="font-medium tabular-nums text-gray-900">{formatSpecNumber(forexInstrument.pipSize)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-gray-500">Units per lot</dt>
                  <dd className="font-medium tabular-nums text-gray-900">{formatUnits(forexInstrument.unitsPerLot)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-gray-500">Pip value per lot</dt>
                  <dd className="font-medium tabular-nums text-gray-900">
                    {result?.kind === 'forex' && result.pipValuePerLot !== null
                      ? formatMoney(result.pipValuePerLot, ccy)
                      : '—'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-gray-500">Lot increment</dt>
                  <dd className="font-medium tabular-nums text-gray-900">{formatLots(forexInstrument.lotIncrement)}</dd>
                </div>
                {forexInstrument.notes && <p className="pt-1 text-[11px] text-gray-500">{forexInstrument.notes}</p>}
              </dl>
            ) : calcKind === 'futures' && futuresContract ? (
              <dl className="space-y-2 text-[13px]">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-gray-500">Contract</dt>
                  <dd className="font-medium text-gray-900">{futuresContract.symbol} · {futuresContract.name}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-gray-500">Tick size</dt>
                  <dd className="font-medium tabular-nums text-gray-900">{formatSpecNumber(futuresContract.tickSize)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-gray-500">Tick value</dt>
                  <dd className="font-medium tabular-nums text-gray-900">{formatMoney(futuresContract.tickValue, 'USD')}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-gray-500">Per point</dt>
                  <dd className="font-medium tabular-nums text-gray-900">{formatMoney(futuresContract.pointValue, 'USD')}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-gray-500">Ticks per point</dt>
                  <dd className="font-medium tabular-nums text-gray-900">{formatDistance(futuresContract.ticksPerPoint)}</dd>
                </div>
              </dl>
            ) : isCfd && cfdSpec ? (
              <dl className="space-y-2 text-[13px]">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-gray-500">Deriv name</dt>
                  <dd className="text-right font-medium text-gray-900">{cfdSpec.derivName}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-gray-500">Contract size</dt>
                  <dd className="font-medium tabular-nums text-gray-900">{formatSpecNumber(cfdSpec.contractSize)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-gray-500">Min volume</dt>
                  <dd className="font-medium tabular-nums text-gray-900">{formatVolume(cfdSpec.volumeMin)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-gray-500">Max volume</dt>
                  <dd className="font-medium tabular-nums text-gray-900">{formatSpecNumber(cfdSpec.volumeLimit)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-gray-500">Pip size</dt>
                  <dd className="font-medium tabular-nums text-gray-900">{formatSpecNumber(cfdSpec.pipSize)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-gray-500">Price digits</dt>
                  <dd className="font-medium tabular-nums text-gray-900">{cfdSpec.digits}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-gray-500">Settles in</dt>
                  <dd className="font-medium text-gray-900">USD</dd>
                </div>
                <p className="pt-1 text-[11px] text-gray-500">{DERIV_SPECS_SOURCE} Minimum volumes can differ by account region.</p>
              </dl>
            ) : (
              <p className="text-[13px] text-gray-500">
                No verified specifications for {inputs.symbol}. The calculator only shows specifications published by
                a broker or exchange source it can cite; none are published for this instrument, so none are shown.
              </p>
            )}
            <p className="mt-3 border-t border-gray-200 pt-2 text-[11px] text-gray-500">
              Verify specifications against your broker before trading.
            </p>
          </Panel>
          <Panel title="Data sources">
            <ul className="space-y-1.5 text-[12px] text-gray-500">
              <li>
                Pip sizes, position-size conventions and contract tick/point values were read from the
                FreeTradeJournal calculator&apos;s own specification table. Deriv synthetic instrument names were
                verified against Deriv&apos;s published markets documentation.
              </li>
              <li>
                Deriv crypto and synthetic CFD specifications (contract size, minimum volume, pip size) come from
                Deriv&apos;s own published pricing feed — {DERIV_SPECS_SOURCE}
              </li>
              <li>
                {needsConversion
                  ? conversionUnavailable
                    ? `Conversion ${quoteCcy} → ${ccy} has no available rate — enter a manual rate above to calculate.`
                    : `Conversion ${quoteCcy} → ${ccy} is ${
                      rateOverrides[`${quoteCcy}${ccy}`]
                        ? 'your manual rate'
                        : 'a static reference value, not a live quote'
                    }, so the calculated size can differ slightly from your broker.`
                  : 'No currency conversion is needed for this selection.'}
              </li>
            </ul>
          </Panel>
        </div>
      </div>

      {/* ── EDUCATIONAL NOTICE ───────────────────────────────────────── */}
      <section aria-label="Educational notice" className="mt-4 rounded-lg border border-gray-200 bg-panel px-4 py-3">
        <p className="text-[12px] leading-relaxed text-gray-500">
          <span className="font-semibold text-gray-700">Educational tool, not trading advice.</span> Results are
          arithmetic from the numbers you enter, not a recommendation to take any trade, and a correctly sized
          position can still be a losing trade. Pip sizes and contract values follow common conventions, but
          brokers differ — some quote gold and silver differently and CFD contract sizes vary by platform. Check
          the pip or tick value shown here against your own platform before relying on it. Deriv CFD sizes are
          rounded down to multiples of the published minimum volume; your broker may allow finer steps, and
          minimum volumes can differ by account region. Exchange rates used for currency conversion are static
          reference values or rates you supply manually, never live executable prices, so the calculated size can
          differ slightly from your broker&apos;s. Position sizing limits how much one trade can cost you; it does
          not make losses impossible.
        </p>
      </section>
    </div>
  )
}

export default PositionCalculator
