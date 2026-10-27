import React from 'react'
import Badge from '../ui/Badge'
import { formatRelativeTime } from '../../utils/formatTime'
import type { AdminEventRecord } from '../../lib/admin/types'

export const eventLabel = (e: AdminEventRecord): string => {
  switch (e.type) {
    case 'admin_login':
      return e.outcome === 'success' ? 'Admin signed in' : e.outcome === 'failure' ? 'Admin sign-in failed' : 'Admin sign-in'
    case 'admin_logout': return 'Admin signed out'
    case 'admin_denied': return 'Unauthorized admin data access'
    case 'ai_extract':
      return e.outcome === 'success' ? 'Chart extraction handled' : 'Chart extraction failed'
    case 'ai_verify':
      return e.outcome === 'success' ? 'Price verification handled' : 'Price verification failed'
    case 'server_start': return 'Server started'
    case 'admin_provider_link': return 'Billing provider dashboard opened'
    default: return e.type
  }
}

const eventVariant = (e: AdminEventRecord): 'default' | 'primary' | 'success' | 'danger' | 'warning' | 'info' => {
  switch (e.type) {
    case 'admin_login': return e.outcome === 'success' ? 'success' : e.outcome === 'failure' ? 'danger' : 'default'
    case 'admin_logout': return 'default'
    case 'admin_denied': return 'warning'
    case 'ai_extract':
    case 'ai_verify': return e.outcome === 'success' ? 'info' : 'danger'
    case 'server_start': return 'primary'
    case 'admin_provider_link': return 'info'
    default: return 'default'
  }
}

/**
 * Compact list of recent server/admin events (PRD §4 — real events only).
 * Timestamps render in the browser's locale like the rest of the app; the
 * underlying values are stored ISO (UTC) and bucketed in UTC server-side.
 */
const RecentEvents: React.FC<{ events: AdminEventRecord[] }> = ({ events }) => {
  if (events.length === 0) return null
  return (
    <ul className="flex flex-col divide-y divide-gray-100" aria-label="Recent administrative and system events">
      {events.map((e, i) => (
        <li key={`${e.ts}-${e.type}-${i}`} className="flex items-center justify-between gap-3 py-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <Badge variant={eventVariant(e)} size="xs" dot>
              {eventLabel(e)}
            </Badge>
          </div>
          <span className="shrink-0 text-xs text-gray-500 tabular-nums" title={new Date(e.ts).toISOString()}>
            {formatRelativeTime(e.ts)}
          </span>
        </li>
      ))}
    </ul>
  )
}

export default RecentEvents
