import React from 'react'
import EmptyState from '../ui/EmptyState'

interface UnavailablePanelProps {
  title: string
  /** The server-supplied dependency description for the missing source. */
  reason: string
  className?: string
}

/**
 * Chart/slot panel for a metric whose data source does not exist (PRD §6:
 * "show an honest unavailable or not-yet-tracked state and document the
 * dependency"). The panel keeps the destined slot in the layout and matches
 * the chart panel's content height (`h-[240px]` body) so the grid rows stay
 * aligned — when the source exists in a later phase, the chart drops in
 * here unchanged.
 */
const UnavailablePanel: React.FC<UnavailablePanelProps> = ({ title, reason, className = '' }) => (
  <section
    aria-label={title}
    className={`rounded-lg border border-gray-200 bg-panel p-4 sm:p-5 ${className}`}
  >
    <div className="flex items-center gap-1.5">
      <h3 className="truncate text-[15px] font-semibold text-gray-900">{title}</h3>
    </div>
    <div className="mt-3 mb-3.5 h-px w-full bg-line/70" aria-hidden="true" />
    <div className="flex h-[240px] flex-1 items-center justify-center">
      <EmptyState title="Not yet tracked" description={reason} className="py-0" />
    </div>
  </section>
)

export default UnavailablePanel
