import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  resolveAdminRange,
  rangeQuery,
  ADMIN_MAX_SPAN_DAYS,
  type AdminRange,
} from './range'

const DAY = 86_400_000

/** Fixed "now": 2026-10-20T09:00:00.000Z (mid-UTC-day). */
const NOW = new Date('2026-10-20T09:00:00.000Z')
const TODAY = Date.parse('2026-10-20T00:00:00.000Z')

/** Test helper: resolve and return the range or fail loudly. */
const expectRange = (resolved: { ok: boolean; range: unknown; error: string | null }): AdminRange => {
  if (!resolved.ok || !resolved.range) throw new Error(`expected a resolved range: ${resolved.error}`)
  return resolved.range as AdminRange
}

const assertWindow = (range: AdminRange, fromMs: number, toMs: number) => {
  assert.strictEqual(range.fromMs, fromMs)
  assert.strictEqual(range.toMs, toMs)
  assert.strictEqual(range.prevToMs, fromMs, 'previous window ends exactly at the current start')
  assert.strictEqual(range.prevFromMs, fromMs - (toMs - fromMs), 'previous window has identical length')
}

describe('admin range resolution (UTC)', () => {
  it('presets cover exactly N days including today, UTC-anchored', () => {
    const r7 = expectRange(resolveAdminRange('7d', null, NOW))
    assertWindow(r7, TODAY - 6 * DAY, TODAY + DAY)
    assert.strictEqual(r7.spanDays, 7)
    assert.strictEqual(r7.label, 'Last 7 days')

    const r30 = expectRange(resolveAdminRange('30d', null, NOW))
    assertWindow(r30, TODAY - 29 * DAY, TODAY + DAY)
    assert.strictEqual(r30.spanDays, 30)

    const r90 = expectRange(resolveAdminRange('90d', null, NOW))
    assertWindow(r90, TODAY - 89 * DAY, TODAY + DAY)
    assert.strictEqual(r90.spanDays, 90)
  })

  it('presets never overlap their previous window', () => {
    for (const preset of ['7d', '30d', '90d'] as const) {
      const r = expectRange(resolveAdminRange(preset, null, NOW))
      assert.strictEqual(r.prevToMs, r.fromMs)
      assert.ok(r.prevFromMs < r.prevToMs)
    }
  })

  it('custom range resolves the exact UTC days inclusive', () => {
    const r = expectRange(resolveAdminRange('custom', { from: '2026-09-01', to: '2026-09-07' }, NOW))
    assertWindow(r, Date.parse('2026-09-01T00:00:00.000Z'), Date.parse('2026-09-08T00:00:00.000Z'))
    assert.strictEqual(r.spanDays, 7)
  })

  it('custom range rejects inverted, invalid, oversized and missing inputs with the same contract', () => {
    for (const input of [
      { from: '2026-09-07', to: '2026-09-01' },
      { from: 'banana', to: '2026-09-01' },
      { from: '', to: '' },
      { from: '2026-01-01', to: new Date(Date.parse('2026-01-01T00:00:00.000Z') + (ADMIN_MAX_SPAN_DAYS + 4) * DAY).toISOString().slice(0, 10) },
    ]) {
      const r = resolveAdminRange('custom', input, NOW)
      assert.ok(!r.ok, JSON.stringify(input))
      assert.ok(!r.range)
      assert.ok(r.error)
    }
  })

  it('a future custom range resolves as pure math (the server owns the no-future rule)', () => {
    // The client resolves pure UTC math; server-side range validation owns
    // the "no future beyond tomorrow" rule. This documents the split.
    const r = expectRange(resolveAdminRange('custom', { from: '2027-01-01', to: '2027-01-31' }, NOW))
    assert.strictEqual(r.spanDays, 31)
  })

  it('query payload serialises the exact windows', () => {
    const q = rangeQuery(expectRange(resolveAdminRange('7d', null, NOW)))
    assert.strictEqual(new Date(q.from).getTime(), TODAY - 6 * DAY)
    assert.strictEqual(new Date(q.to).getTime(), TODAY + DAY)
    assert.strictEqual(new Date(q.prevFrom).getTime(), TODAY - 13 * DAY)
    assert.strictEqual(new Date(q.prevTo).getTime(), TODAY - 6 * DAY)
  })

  it('day boundaries are exact UTC multiples regardless of local offset', () => {
    const r = expectRange(resolveAdminRange('7d', null, NOW))
    assert.strictEqual(r.fromMs % DAY, 0)
    assert.strictEqual(r.toMs % DAY, 0)
  })
})
