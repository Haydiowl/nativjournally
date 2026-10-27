import React from 'react'
import InfoHint from '../ui/InfoHint'

interface KpiCardProps {
  label: string
  /** Shared InfoHint explanation beside the label (hover + click). */
  info?: string
  /** Headline figure. Omit when the metric's data source is unavailable. */
  value?: string
  tone?: 'positive' | 'negative' | 'neutral'
  /** Small context line under the value (same spot as the main-app tiles). */
  caption?: string
  /** Neutral period-over-period pill, e.g. "+3 vs prev". Never implies good/bad. */
  delta?: string
  /** Set when the server declares the metric's data source missing. */
  unavailableReason?: string
}

const toneClass = (tone: KpiCardProps['tone']): string =>
  tone === 'positive' ? 'text-green-600'
    : tone === 'negative' ? 'text-red-600'
      : 'text-gray-900'

/**
 * Admin KPI tile. Reuses the main app's dashboard tile shell exactly
 * (Dashboard / TradeStatsCards pattern): panel card, muted xs label row,
 * bold tabular value, small context line, neutral border pill.
 *
 * Unavailable tiles keep their slot in the grid and say exactly why the
 * metric is not tracked — the reason text comes from the server payload,
 * never the client (PRD Phase 1 §6).
 */
const KpiCard: React.FC<KpiCardProps> = ({
  label,
  info,
  value,
  tone = 'neutral',
  caption,
  delta,
  unavailableReason,
}) => (
  <div className="flex min-w-0 flex-col rounded-lg border border-gray-200 bg-panel p-3">
    <p className="flex items-center gap-1 text-[11px] text-gray-500">
      <span className="truncate">{label}</span>
      {info && <InfoHint content={info} />}
    </p>
    {value != null && !unavailableReason ? (
      <>
        <div className="mt-1 flex items-center justify-between gap-2">
          <p className={`truncate text-base font-bold tabular-nums lg:text-[15px] xl:text-xl ${toneClass(tone)}`}>
            {value}
          </p>
          {delta && (
            <span className="shrink-0 rounded-full border border-line px-2 py-0.5 text-[11px] font-medium tabular-nums text-gray-400">
              {delta}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-xs text-gray-500">{caption ?? '\u00A0'}</p>
      </>
    ) : (
      <>
        <p className="mt-1 text-sm font-semibold text-gray-600">Not yet tracked</p>
        <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-gray-500" title={unavailableReason}>
          {unavailableReason ?? 'Data source not available in this build.'}
        </p>
      </>
    )}
  </div>
)

export default KpiCard
