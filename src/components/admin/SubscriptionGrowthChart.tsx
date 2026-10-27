import React from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { formatAdminDay } from '../../lib/admin/range'

/* Same chart token set as ServerActivityChart (the codebase's literals). */
const TICK = { fill: '#8B9098', fontSize: 11 }
const TOOLTIP_STYLE = { backgroundColor: '#1C1D22', border: '1px solid #26262F', borderRadius: 8, fontSize: 12 }

/**
 * Subscription starts vs effective cancellations per UTC day (Phase 3).
 * Both series are real export timestamps — never projections or trends
 * computed from data the export does not contain.
 */
const SubscriptionGrowthChart: React.FC<{
  daily: { date: string; starts: number; cancels: number }[]
}> = ({ daily }) => {
  if (daily.length === 0) return null
  const active = daily.filter((d) => d.starts > 0 || d.cancels > 0)
  if (active.length === 0) {
    return null // nothing in window — the page shows the empty state
  }
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={daily} margin={{ left: 0, right: 8, top: 8 }}>
        <XAxis dataKey="date" tick={TICK} minTickGap={40} tickFormatter={(d: string) => formatAdminDay(d)} />
        <YAxis tick={TICK} allowDecimals={false} width={28} />
        <Tooltip
          contentStyle={TOOLTIP_STYLE}
          labelStyle={{ color: '#F5F5F7' }}
          labelFormatter={(d: string) => `${formatAdminDay(d)} (UTC)`}
          cursor={{ fill: '#3B82F6', fillOpacity: 0.06 }}
          formatter={(value: number | undefined, name: string) => [
            String(value ?? 0),
            name === 'starts' ? 'Subscription starts' : 'Effective cancellations',
          ]}
        />
        <Bar dataKey="starts" fill="#3B82F6" radius={[2, 2, 0, 0]} isAnimationActive={false} />
        <Bar dataKey="cancels" fill="#EF4444" radius={[2, 2, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>
  )
}

export default SubscriptionGrowthChart
