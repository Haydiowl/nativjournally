import { findForexInstrument } from './forexInstruments'
import { findFuturesContract } from './futuresContracts'
import { findCfdSpec } from './derivSpecs'
import { isSameCurrency, resolveRate, type RateOverrides } from './rates'
import type {
  CfdResult,
  CalculatorInputs,
  CalculatorResult,
  ForexResult,
  FuturesResult,
  ProfitTargetRow,
  RateSource,
  RiskLevelRow,
  ValidationIssue,
} from './types'

/**
 * Position Calculator engine (Phase Final §34/§35).
 *
 * Every function here is pure and deterministic: no React state, no browser
 * globals, no network. That keeps the arithmetic testable in isolation and stops
 * UI concerns leaking into financial maths.
 */

/** Risk percentages offered by "Size at other risk levels" (§18). */
export const RISK_LEVELS = [0.25, 0.5, 1, 1.5, 2, 3]

/** R multiples offered by "Profit targets" (§19/§25). */
export const R_MULTIPLES = [1, 2, 3]

/**
 * Round DOWN to the nearest supported increment (§13/§24/§35).
 *
 * Rounding to nearest could push the position above the user's target risk, so
 * it is never used for sizing. Floating point is handled by working in integer
 * increments, which avoids cases like 0.29 -> 0.28 from naive float division.
 */
export function floorToIncrement(value: number, increment: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  if (!Number.isFinite(increment) || increment <= 0) return 0
  const steps = Math.floor(value / increment + 1e-9)
  // Re-round to kill binary floating point dust (e.g. 0.29000000000000004).
  return Number((steps * increment).toFixed(10))
}

/** Target risk in the account currency (§6). */
export function computeTargetRisk(
  accountBalance: number,
  riskMode: 'percent' | 'fixed',
  riskPercent: number,
  riskFixed: number
): number {
  if (riskMode === 'fixed') return riskFixed
  return (accountBalance * riskPercent) / 100
}

/**
 * Account-currency value of ONE PIP for ONE standard lot of `instrument`.
 *
 * The value is first expressed in the quote currency, then converted into the
 * account currency when they differ (§10/§11). Returns `null` when the required
 * rate is unavailable, so callers can show an empty state rather than a guess.
 */
export function pipValuePerStandardLot(
  instrumentSymbol: string,
  accountCurrency: CalculatorInputs['accountCurrency'],
  overrides: RateOverrides = {}
): { value: number | null; source: RateSource; pair: string; rate: number | null } {
  const instrument = findForexInstrument(instrumentSymbol)
  if (!instrument) return { value: null, source: 'unavailable', pair: '', rate: null }

  // Metals quote USD per ounce; the pip value is already in the quote currency.
  const inQuoteCurrency = instrument.pipSize * instrument.unitsPerLot

  if (isSameCurrency(instrument.quote, accountCurrency)) {
    return { value: inQuoteCurrency, source: 'manual', pair: instrument.quote, rate: 1 }
  }

  const rate = resolveRate(instrument.quote, accountCurrency, overrides)
  if (rate.source === 'unavailable' || !Number.isFinite(rate.rate)) {
    return {
      value: null,
      source: 'unavailable',
      pair: `${instrument.quote}${accountCurrency}`,
      rate: null,
    }
  }
  return {
    value: inQuoteCurrency * rate.rate,
    source: rate.source,
    pair: `${instrument.quote}${accountCurrency}`,
    rate: rate.rate,
  }
}

/** Risk, in the account currency, of one standard lot at `stopPips`. */
export function riskPerStandardLot(
  instrumentSymbol: string,
  stopPips: number,
  accountCurrency: CalculatorInputs['accountCurrency'],
  overrides: RateOverrides = {}
): {
  value: number | null
  pipValue: number | null
  source: RateSource
  pair: string
  rate: number | null
} {
  const pip = pipValuePerStandardLot(instrumentSymbol, accountCurrency, overrides)
  if (pip.value === null) {
    return { value: null, pipValue: null, source: pip.source, pair: pip.pair, rate: pip.rate }
  }
  return {
    value: pip.value * stopPips,
    pipValue: pip.value,
    source: pip.source,
    pair: pip.pair,
    rate: pip.rate,
  }
}

/** Risk : reward ratio from stop and take-profit distances (§17). */
export function computeRiskReward(stop: number, takeProfit: number | null): number | null {
  if (!Number.isFinite(stop) || stop <= 0) return null
  if (takeProfit === null || !Number.isFinite(takeProfit) || takeProfit <= 0) return null
  return takeProfit / stop
}

/** Row helpers for "Size at other risk levels" (§18) / futures / CFD equivalents. */
function buildLevels(
  accountBalance: number,
  sizeAt: (riskAmount: number) => number | null,
  mode: 'forex' | 'futures' | 'cfd'
): RiskLevelRow[] {
  return RISK_LEVELS.map(percent => {
    const riskAmount = (accountBalance * percent) / 100
    const size = sizeAt(riskAmount)
    return {
      percent,
      riskAmount,
      lots: mode === 'forex' ? size : null,
      contracts: mode === 'futures' ? size : null,
      volume: mode === 'cfd' ? size : null,
    }
  })
}

/** 1R / 2R / 3R targets (§19). */
function buildTargets(
  distance: number,
  valuePerUnitDistance: number,
  size: number
): ProfitTargetRow[] {
  return R_MULTIPLES.map(rMultiple => ({
    rMultiple,
    distance: distance * rMultiple,
    profit: distance * rMultiple * valuePerUnitDistance * size,
  }))
}

export function calculateForex(inputs: CalculatorInputs, overrides: RateOverrides = {}): ForexResult | null {
  const instrument = findForexInstrument(inputs.symbol)
  const stop = inputs.stop
  if (!instrument || !Number.isFinite(stop) || stop <= 0) return null

  const targetRisk = computeTargetRisk(
    inputs.accountBalance,
    inputs.riskMode,
    inputs.riskPercent,
    inputs.riskFixed
  )
  if (!Number.isFinite(targetRisk) || targetRisk <= 0) return null

  const riskModel = riskPerStandardLot(instrument.symbol, stop, inputs.accountCurrency, overrides)
  if (riskModel.value === null || riskModel.value <= 0) return null

  const rawLots = targetRisk / riskModel.value
  // §13 — always down, so the position can never exceed the target risk.
  const lots = floorToIncrement(rawLots, instrument.lotIncrement)

  const actualRisk = lots * riskModel.value
  const pipValueAtSize = riskModel.pipValue === null ? null : riskModel.pipValue * lots
  const riskReward = computeRiskReward(stop, inputs.takeProfit)

  const levels = buildLevels(
    inputs.accountBalance,
    riskAmount => {
      const raw = riskAmount / riskModel.value!
      return floorToIncrement(raw, instrument.lotIncrement)
    },
    'forex'
  )

  const targets = buildTargets(stop, riskModel.pipValue ?? 0, lots)

  return {
    kind: 'forex',
    instrument,
    targetRisk,
    rawLots,
    lots,
    miniLots: lots * 10,
    microLots: lots * 100,
    units: lots * instrument.unitsPerLot,
    actualRisk,
    pipValueAtSize: pipValueAtSize ?? 0,
    pipValuePerLot: riskModel.pipValue,
    riskPerStandardLot: riskModel.value,
    riskReward,
    levels,
    targets,
    // Only meaningful when a currency conversion actually happened.
    conversion:
      riskModel.pair && instrument.quote !== inputs.accountCurrency && riskModel.rate !== null
        ? { pair: riskModel.pair, rate: riskModel.rate, source: riskModel.source }
        : undefined,
  }
}

export function calculateFutures(inputs: CalculatorInputs): FuturesResult | null {
  const contract = findFuturesContract(inputs.symbol)
  if (!contract) return null

  // The UI lets the stop be entered in ticks or points; both resolve to ticks.
  const stopTicks =
    inputs.stopUnit === 'points' ? inputs.stop * contract.ticksPerPoint : inputs.stop

  if (!Number.isFinite(stopTicks) || stopTicks <= 0) return null

  const targetRisk = computeTargetRisk(
    inputs.accountBalance,
    inputs.riskMode,
    inputs.riskPercent,
    inputs.riskFixed
  )
  if (!Number.isFinite(targetRisk) || targetRisk <= 0) return null

  const riskPerContract = stopTicks * contract.tickValue
  if (riskPerContract <= 0) return null

  const rawContracts = targetRisk / riskPerContract
  // §24 — whole contracts, always rounded DOWN.
  const contracts = Math.floor(rawContracts + 1e-9)

  const actualRisk = contracts * riskPerContract

  const takeProfitTicks =
    inputs.takeProfit === null || !Number.isFinite(inputs.takeProfit) || inputs.takeProfit <= 0
      ? null
      : inputs.stopUnit === 'points'
        ? inputs.takeProfit * contract.ticksPerPoint
        : inputs.takeProfit

  const riskReward = computeRiskReward(stopTicks, takeProfitTicks)

  const levels = buildLevels(
    inputs.accountBalance,
    riskAmount => Math.floor(riskAmount / riskPerContract + 1e-9),
    'futures'
  )

  const targets = buildTargets(stopTicks, contract.tickValue, contracts)

  return {
    kind: 'futures',
    contract,
    targetRisk,
    rawContracts,
    contracts,
    actualRisk,
    riskPerContract,
    stopTicks,
    riskReward,
    levels,
    targets,
  }
}

/**
 * Round DOWN to the nearest multiple of a CFD's published minimum volume.
 *
 * Deriv's feed publishes volume_min but not volume_step. MetaTrader requires
 * each symbol's minimum volume to be an exact multiple of its step, so every
 * multiple of the minimum is a valid, step-compliant volume on every account
 * region. Rounding down (never up) keeps the position at or below the target
 * risk; a result of 0 means even one minimum unit is too big for the risk.
 */
export function floorToMinMultiple(value: number, volumeMin: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  if (!Number.isFinite(volumeMin) || volumeMin <= 0) return 0
  const steps = Math.floor(value / volumeMin + 1e-9)
  return Number((steps * volumeMin).toFixed(10))
}

/**
 * Deriv CFD sizing (crypto + synthetic indices), Correction Phase 5.
 *
 * Verified model — profit_currency USD, calc_mode CFD / CFD Leverage:
 *   P&L = volume × contract_size × price change
 * so the risk of 1.00 volume at a stop of `stopPriceDistance` price units is
 * `stopPriceDistance × contract_size`, and volume = targetRisk ÷ that value,
 * floored to multiples of the published minimum volume and capped at the
 * published maximum. Stop entered in price points, or in ticks (× pip_size).
 */
export function calculateCfd(inputs: CalculatorInputs): CfdResult | null {
  const spec = findCfdSpec(inputs.symbol)
  if (!spec) return null

  const stopPriceDistance =
    inputs.stopUnit === 'ticks' ? inputs.stop * spec.pipSize : inputs.stop
  if (!Number.isFinite(stopPriceDistance) || stopPriceDistance <= 0) return null

  const targetRisk = computeTargetRisk(
    inputs.accountBalance,
    inputs.riskMode,
    inputs.riskPercent,
    inputs.riskFixed
  )
  if (!Number.isFinite(targetRisk) || targetRisk <= 0) return null

  const riskPerVolume = stopPriceDistance * spec.contractSize
  if (riskPerVolume <= 0) return null

  const rawVolume = targetRisk / riskPerVolume
  // Round DOWN to the published minimum's multiples — never above target risk.
  let volume = floorToMinMultiple(rawVolume, spec.volumeMin)
  // Cap at the published single-ticket maximum (rounding down, still on-step).
  if (volume > spec.volumeLimit) {
    volume = floorToMinMultiple(spec.volumeLimit, spec.volumeMin)
  }
  const belowMin = volume < spec.volumeMin

  const actualRisk = volume * riskPerVolume

  const takeProfitPrice =
    inputs.takeProfit === null || !Number.isFinite(inputs.takeProfit) || inputs.takeProfit <= 0
      ? null
      : inputs.stopUnit === 'ticks'
        ? inputs.takeProfit * spec.pipSize
        : inputs.takeProfit

  const riskReward = computeRiskReward(stopPriceDistance, takeProfitPrice)

  const levels = buildLevels(
    inputs.accountBalance,
    riskAmount => floorToMinMultiple(riskAmount / riskPerVolume, spec.volumeMin),
    'cfd'
  )

  const targets = buildTargets(stopPriceDistance, spec.contractSize, volume)

  return {
    kind: 'cfd',
    spec,
    targetRisk,
    rawVolume,
    volume,
    belowMin,
    underlyingUnits: volume * spec.contractSize,
    actualRisk,
    riskPerVolume,
    stopPriceDistance,
    riskReward,
    levels,
    targets,
  }
}

/** Dispatch on the selected market mode. */
export function calculate(
  inputs: CalculatorInputs,
  overrides: RateOverrides = {}
): CalculatorResult | null {
  if (inputs.mode === 'forex') return calculateForex(inputs, overrides)
  if (inputs.mode === 'futures') return calculateFutures(inputs)
  return calculateCfd(inputs)
}

/**
 * Validation (§28). Returns an empty array when the inputs are usable.
 * The calculator refuses to render results while any blocking issue exists, so
 * NaN/Infinity/negative states can never reach the result UI.
 */
export function validateInputs(inputs: CalculatorInputs): ValidationIssue[] {
  const issues: ValidationIssue[] = []
  const finitePositive = (n: number) => Number.isFinite(n) && n > 0

  if (!finitePositive(inputs.accountBalance)) {
    issues.push({ field: 'accountBalance', message: 'Account balance must be greater than 0.' })
  }
  if (inputs.riskMode === 'percent') {
    if (!finitePositive(inputs.riskPercent)) {
      issues.push({ field: 'riskPercent', message: 'Risk percent must be greater than 0.' })
    } else if (inputs.riskPercent > 100) {
      issues.push({ field: 'riskPercent', message: 'Risk percent cannot exceed 100%.' })
    }
  } else if (!finitePositive(inputs.riskFixed)) {
    issues.push({ field: 'riskFixed', message: 'Fixed risk must be greater than 0.' })
  }

  if (!finitePositive(inputs.stop)) {
    issues.push({
      field: 'stop',
      message:
        inputs.mode === 'forex'
          ? 'Stop loss must be greater than 0 pips.'
          : inputs.mode === 'futures'
            ? 'Stop distance must be greater than 0 ticks.'
            : 'Stop distance must be greater than 0.',
    })
  }

  if (inputs.takeProfit !== null) {
    if (!Number.isFinite(inputs.takeProfit) || inputs.takeProfit < 0) {
      issues.push({ field: 'takeProfit', message: 'Take profit cannot be negative.' })
    }
  }

  if (inputs.mode === 'forex' && !findForexInstrument(inputs.symbol)) {
    issues.push({ field: 'symbol', message: 'Select a Forex instrument.' })
  }
  if (inputs.mode === 'futures' && !findFuturesContract(inputs.symbol)) {
    issues.push({ field: 'symbol', message: 'Select a futures contract.' })
  }
  if (inputs.mode === 'cfd' && !findCfdSpec(inputs.symbol)) {
    issues.push({ field: 'symbol', message: 'Select an instrument with verified contract specifications.' })
  }

  return issues
}

/** Sensible starting state, and the target of the Reset action (§31). */
export function defaultInputs(): CalculatorInputs {
  return {
    mode: 'forex',
    accountCurrency: 'USD',
    accountBalance: 10_000,
    riskMode: 'percent',
    riskPercent: 1,
    riskFixed: 100,
    symbol: 'EURUSD',
    stop: 20,
    takeProfit: null,
    stopUnit: 'ticks',
  }
}
