import React, { useState } from 'react'
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
} from 'recharts'
import { formatAdminDay } from '../../lib/admin/range'

/* Same chart token set as ServerActivityChart (the codebase's literals). */
const TICK = { fill: '#8B9098', fontSize: 11 }
const TOOLTIP_STYLE = { backgroundColor: '#1C1D22', border: '1px solid #26262F', borderRadius: 8, fontSize: 12 }

/**
 * Active devices (unique anonymous local ids) and event volume per UTC day
 * (Phase 4). Two series, two Y scales of the same story: devices first,
 * events second — they are never conflated in one number.
 */
const DeviceActivityChart: React.FC<{
  dailyActive: { date: string; count: number }[]
  dailyEvents: { date: string; count: number }[]
}> = ({ dailyActive, dailyEvents }) => {
  const [showEvents, setShowEvents] = useState(false)
  const daily = dailyActive.map((d, i) => ({
    date: d.date,
    devices: d.count,
    events: dailyEvents[i]?.count ?? 0,
  }))
  if (dailyActive.length === 0) return null
  const key = showEvents ? 'events' : 'devices'
  return (
    <div>
      <div className="mb-2 flex justify-end">
        <button
          type="button"
          onClick={() => setShowEvents(v => !v)}
          className="text-[11px] font-medium text-gray-500 transition-colors hover:text-gray-900"
          aria-pressed={showEvents}
        >
          {showEvents ? 'Showing events' : 'Showing devices'} — switch
        </button>
      </div>
      <ResponsiveContainer width="100%" height={240}>
        <BarChart data={daily} margin={{ left: 0, right: 8, top: 8 }}>
          <XAxis dataKey="date" tick={TICK} minTickGap={40} tickFormatter={(d: string) => formatAdminDay(d)} />
          <YAxis tick={TICK} allowDecimals={false} width={28} />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            labelStyle={{ color: '#F5F5F7' }}
            labelFormatter={(d: string) => `${formatAdminDay(d)} (UTC)`}
            cursor={{ fill: '#3B82F6', fillOpacity: 0.06 }}
            formatter={(value: number | undefined) => [String(value ?? 0), showEvents ? 'Events' : 'Active devices']}
          />
          <Bar
            dataKey={key}
            fill={key === 'devices' ? '#3B82F6' : '#2563EB'}
            radius={[2, 2, 0, 0]}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

export default DeviceActivityChart
