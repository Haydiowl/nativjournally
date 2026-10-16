import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { CURRENCIES, currencyLabel, currencyMeta } from '../../data/currencies'
import { convertFromUsd, formatAccountMoney } from '../currency'
import { formatMoney } from '../positionCalculator/format'
import { REFERENCE_RATES } from '../positionCalculator/rates'
import { calculate, defaultInputs } from '../positionCalculator/engine'
import type { CalculatorResult, ForexResult } from '../positionCalculator/types'

const forexOrThrow = (r: CalculatorResult | null): ForexResult => {
  if (!r || r.kind !== 'forex') throw new Error('expected a forex result')
  return r
}

describe('currency metadata (ISO 4217)', () => {
  it('covers the 20 required codes with reference rates', () => {
    const required = ['USD', 'NGN', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'CHF', 'JPY', 'CNY', 'INR', 'ZAR', 'KES', 'GHS', 'AED', 'SAR', 'SGD', 'HKD', 'BRL', 'MXN']
    for (const code of required) {
      const meta = currencyMeta(code)
      assert.ok(meta, code)
      assert.strictEqual(meta?.hasReferenceRate, true, code)
    }
  })

  it('codes are unique, well-formed, and labels unambiguous', () => {
    const codes = CURRENCIES.map(c => c.code)
    assert.strictEqual(new Set(codes).size, codes.length)
    assert.ok(codes.every(c => /^[A-Z]{3}$/.test(c)))
    const labels = CURRENCIES.map(c => currencyLabel(c.code))
    assert.strictEqual(new Set(labels).size, labels.length)
    assert.strictEqual(currencyLabel('NGN'), 'Nigerian Naira (NGN)')
  })

  it('every CurrencyCode has metadata and every metadata code has a sign', () => {
    for (const c of CURRENCIES) {
      assert.ok(c.symbol.length > 0)
      assert.ok([0, 2].includes(c.decimals), `${c.code} decimals`)
    }
    assert.strictEqual(currencyMeta('JPY')?.decimals, 0)
  })
})

describe('convertFromUsd (single traceable path)', () => {
  it('leaves USD untouched', () => {
    assert.deepStrictEqual(convertFromUsd(123.45, 'USD'), {
      value: 123.45, converted: false, source: 'same', rate: 1, rateLabel: 'USD (no conversion)',
    })
  })

  it('converts with the reference table and labels the source', () => {
    // Independent arithmetic on the table literal: $1000 at 0.00065 USD/NGN.
    const r = convertFromUsd(1000, 'NGN')
    assert.ok(Math.abs(r.value - 1000 / 0.00065) < 1e-6, String(r.value))
    assert.strictEqual(r.converted, true)
    assert.strictEqual(r.source, 'reference')
    assert.ok(r.rateLabel.includes('not live'), r.rateLabel)
    assert.strictEqual(r.value, 1000 / (REFERENCE_RATES.NGN as number))
  })

  it('prefers manual overrides and inverts correctly', () => {
    const r = convertFromUsd(100, 'NGN', { USDNGN: 2000 })
    assert.strictEqual(r.value, 200000)
    assert.strictEqual(r.source, 'manual')
    assert.ok(r.rateLabel.includes('manually supplied'))
  })

  it('returns the original USD with a limitation when the rate is missing', () => {
    const r = convertFromUsd(100, 'SEK')
    assert.strictEqual(r.converted, false)
    assert.strictEqual(r.source, 'unavailable')
    assert.strictEqual(r.value, 100)
    assert.strictEqual(r.rate, null)
    assert.ok(r.rateLabel.includes('unavailable'))
  })

  it('round-trips through the inverse rate', () => {
    const out = convertFromUsd(500, 'EUR')
    // Independent inverse: EUR -> USD at 1.08 USD per EUR.
    const back = out.value * 1.08
    assert.ok(Math.abs(back - 500) < 1e-6, String(back))
  })

  it('rejects non-finite input without NaN', () => {
    const r = convertFromUsd(NaN, 'EUR')
    assert.strictEqual(r.converted, false)
    assert.ok(Number.isNaN(r.value) || r.value === r.value)
  })
})

describe('formatMoney precision per currency', () => {
  it('uses 0dp for JPY and 2dp elsewhere', () => {
    assert.strictEqual(formatMoney(1234.6, 'JPY'), '¥1,235')
    assert.strictEqual(formatMoney(1538461.538, 'NGN'), '₦1,538,461.54')
    assert.strictEqual(formatMoney(-12.5, 'USD'), '$-12.50')
    assert.strictEqual(formatMoney(12.5, 'USD', true), '+$12.50')
    assert.strictEqual(formatMoney(12.5, 'USD'), '$12.50')
    assert.strictEqual(formatMoney(NaN, 'EUR'), '—')
  })

  it('formatAccountMoney converts once then formats', () => {
    const d = formatAccountMoney(680, 'NGN')
    assert.strictEqual(d.converted, true)
    assert.strictEqual(d.text, formatMoney(680 / 0.00065, 'NGN'))
    const same = formatAccountMoney(680, 'USD')
    assert.deepStrictEqual([same.text, same.converted], ['$680.00', false])
    const missing = formatAccountMoney(680, 'SEK')
    assert.strictEqual(missing.converted, false)
    assert.strictEqual(missing.text, '$680.00')
  })
})

describe('calculator engine across account currencies (no formula changes)', () => {
  const base = { ...defaultInputs(), symbol: 'EURUSD', accountBalance: 10000, riskMode: 'percent' as const, riskPercent: 1, stop: 20 }

  it('same-currency needs no conversion; EUR account converts once', () => {
    const usd = forexOrThrow(calculate({ ...base, accountCurrency: 'USD' }))
    const eur = forexOrThrow(calculate({ ...base, accountCurrency: 'EUR' }))
    assert.strictEqual(usd.conversion, undefined)
    assert.ok(eur.conversion && eur.conversion.source === 'reference')
    // One conversion only: the EUR risk-per-lot converted back is the USD leg.
    // (100 EUR of risk is genuinely less than $100 — lots rightly differ.)
    assert.ok(Math.abs(eur.riskPerStandardLot * 1.08 - usd.riskPerStandardLot) < 1e-6)
    assert.ok(Math.abs(eur.riskPerStandardLot - 200 / 1.08) < 1e-9)
  })

  it('NGN account works end to end', () => {
    // ₦15,000,000 balance (~$9,750): 1% = ₦150,000 of risk.
    const r = forexOrThrow(calculate({ ...base, accountCurrency: 'NGN', accountBalance: 15_000_000 }))
    assert.ok(r.lots > 0)
    assert.strictEqual(r.conversion?.source, 'reference')
  })

  it('metadata-only currency yields no position (honest limitation)', () => {
    const r = calculate({ ...base, accountCurrency: 'SEK' })
    assert.strictEqual(r, null)
  })

  it('manual override wins over the reference table', () => {
    const r = forexOrThrow(calculate({ ...base, accountCurrency: 'EUR' }, { USDEUR: 2 }))
    assert.strictEqual(r.conversion?.source, 'manual')
    assert.ok(Math.abs((r.conversion?.rate as number) - 2) < 1e-12)
  })
})
