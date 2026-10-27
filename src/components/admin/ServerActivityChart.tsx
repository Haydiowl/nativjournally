import React from 'react'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import type { SystemEventsMetric } from '../../lib/admin/types'
import { formatAdminDay } from '../../lib/admin/range'

/* Recharts constants copied from the existing pages (Dashboard/Analytics):
   these literals ARE the chart token set in this codebase. */
const TICK = { fill: '#8B9098', fontSize: 11 }
const TOOLTIP_STYLE = { backgroundColor: '#1C1D22', border: '1px solid #26262F', borderRadius: 8, fontSize: 12 }

/**
 * Server-event activity over the selected window (PRD §4 — real data only).
 * Daily UTC buckets are zero-filled by the server exactly like the app's
 * own equity/pnl charts; a fresh server shows an honest empty state until
 * real events exist.
 */
const ServerActivityChart: React.FC<{ metric: SystemEventsMetric | null }> = ({ metric }) => {
  const daily = metric?.daily ?? []
  if (daily.length === 0) return null
  return (
    <ResponsiveContainer width="100%" height={240}>
      <AreaChart data={daily} margin={{ left: 0, right: 8, top: 8 }}>
        <defs>
          <linearGradient id="adminActivityFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3B82F6" stopOpacity={0.35} />
            <stop offset="100%" stopColor="#3B82F6" stopOpacity={0} />
          </linearGradient>
        </defs>
        <XAxis dataKey="date" tick={TICK} minTickGap={40} tickFormatter={(d: string) => formatAdminDay(d)} />
        <YAxis tick={TICK} allowDecimals={false} width={28} />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          labelStyle={{ color: '#F5F5F7' }}
          labelFormatter={(d: string) => `${formatAdminDay(d)} (UTC)`}
          formatter={(value: number | undefined) => [String(value ?? 0), 'Events']}
        />
        <Area
          type="monotone" dataKey="count" stroke="#3B82F6" strokeWidth={1.75}
          fill="url(#adminActivityFill)" isAnimationActive={false}
          activeDot={{ r: 3.5, fill: '#F5F5F7', stroke: '#131315', strokeWidth: 2 }}
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}

export default ServerActivityChart
