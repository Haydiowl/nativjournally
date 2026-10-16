import React, { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Trade } from '../../data/trades'
import { breakdown } from '../../lib/edge/metrics'

const money = (v: number, signed = false): string =>
  `${signed && v > 0 ? '+' : ''}$${v.toFixed(2)}`

interface ProgressViewProps {
  trades: Trade[]
}

/**
 * Progress over time (My Edge → Progress, Phase 5): monthly performance with
 * expandable supporting trades, plus repeated-mistake frequency. Definitions
 * match the shared metrics engine (same denominators as everywhere else);
 * improving numbers are never framed as proof of profitability.
 */
const ProgressView: React.FC<ProgressViewProps> = ({ trades }) => {
  const [openMonth, setOpenMonth] = useState<string | null>(null)
  const byId = useMemo(() => new Map(trades.map(t => [t.id, t])), [trades])

  const months = useMemo(() => breakdown(trades, 'month').value.groups, [trades])
  const mistakes = useMemo(() => {
    const counts = new Map<string, { label: string; count: number }>()
    for (const t of trades) {
      if (t.status !== 'closed') continue
      for (const m of t.mistakes) {
        const key = m.trim().toLowerCase()
        if (!key) continue
        const cur = counts.get(key) ?? { label: m.trim(), count: 0 }
        cur.count += 1
        counts.set(key, cur)
      }
    }
    return [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 8)
  }, [trades])

  if (months.length === 0) return null

  return (
    <div className="grid gap-4">
      <section aria-label="Monthly performance" className="rounded-xl border border-gray-200 bg-panel p-5 sm:p-6">
        <h3 className="text-base font-semibold text-gray-900">Monthly performance</h3>
        <div className="mt-3 mb-3.5 h-px w-full bg-line/70" aria-hidden="true" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-gray-500">
                <th className="pb-2 pr-3 font-medium">Month</th>
                <th className="pb-2 pr-3 text-right font-medium">Trades</th>
                <th className="pb-2 pr-3 text-right font-medium">Net</th>
                <th className="pb-2 text-right font-medium">Win rate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line/60">
              {months.map(g => {
                const open = openMonth === g.key
                return (
                  <React.Fragment key={g.key}>
                    <tr>
                      <td className="py-2 pr-3">
                        <button
                          type="button"
                          onClick={() => setOpenMonth(open ? null : g.key)}
                          aria-expanded={open}
                          className="font-medium text-gray-900 hover:text-primary-400"
                        >
                          {g.key}
                        </button>
                      </td>
                      <td className="py-2 pr-3 text-right tabular-nums text-gray-900">{g.eligible}</td>
                      <td className="py-2 pr-3 text-right tabular-nums text-gray-900">{money(g.total, true)}</td>
                      <td className="py-2 text-right tabular-nums text-gray-900">{g.eligible > 0 ? `${g.winRate.toFixed(1)}%` : '—'}</td>
                    </tr>
                    {open && (
                      <tr>
                        <td colSpan={4} className="pb-3">
                          <ul className="divide-y divide-line/60 overflow-hidden rounded-lg border border-line" aria-label={`Trades in ${g.key}`}>
                            {g.tradeIds.map(id => {
                              const t = byId.get(id)
                              if (!t) return null
                              return (
                                <li key={id} className="flex items-center gap-2 px-3 py-1.5 text-[13px]">
                                  <span className="shrink-0 tabular-nums text-gray-500">{t.date}</span>
                                  <Link to={`/trade/${t.id}`} className="min-w-0 flex-1 truncate font-semibold text-gray-900 hover:text-primary-400">
                                    {t.symbol}
                                  </Link>
                                  <span className="shrink-0 tabular-nums text-gray-800">{money(t.pnl, true)}</span>
                                </li>
                              )
                            })}
                          </ul>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-label="Repeated mistakes" className="rounded-xl border border-gray-200 bg-panel p-5 sm:p-6">
        <h3 className="text-base font-semibold text-gray-900">Repeated mistakes</h3>
        <div className="mt-3 mb-3.5 h-px w-full bg-line/70" aria-hidden="true" />
        {mistakes.length === 0 ? (
          <p className="text-sm text-gray-500">No mistake tags recorded yet.</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {mistakes.map(m => (
              <li key={m.label} className="flex items-center justify-between gap-2">
                <span className="text-gray-800">{m.label}</span>
                <span className="shrink-0 tabular-nums text-gray-500">× {m.count}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

export default ProgressView
