import React from 'react'
import SectionHeader from '../ui/SectionHeader'

interface SectionCardProps {
  title: React.ReactNode
  /** Phase 1 §5 — one short line explaining what the section is for. */
  subtitle?: string
  /** Phase 1 §5 — shared info affordance rendered beside the heading. */
  info?: React.ReactNode
  action?: React.ReactNode
  children: React.ReactNode
  className?: string
  labelledBy?: string
  /** Opt out of the header block entirely (headless containers). */
  bare?: boolean
}

/**
 * Phase 1 §4 / Phase 4 §2 — Profit Goal keeps one definite desktop height.
 * Key Reminders no longer uses this constant: it fills the height left in the
 * dashboard's right column so it ends on Profit Goal's bottom line.
 *
 * The height is applied at `lg` and above only: on tablet/mobile the sections
 * stack, and the equal-height requirement is dropped there so nothing is
 * squashed or left with dead space.
 */
export const GOAL_CARD_HEIGHT = 'lg:h-[320px]'

/** Shared dashboard section, built on the shared `SectionHeader` pattern. */
const SectionCard: React.FC<SectionCardProps> = ({
  title,
  subtitle,
  info,
  action,
  children,
  className = '',
  labelledBy,
  bare = false,
}) => {
  return (
    <section
      aria-label={labelledBy ?? (typeof title === 'string' ? title : undefined)}
      className={`flex flex-col rounded-lg border border-gray-200 bg-panel p-4 sm:p-5 ${className}`}
    >
      {bare ? (
        children
      ) : (
        <>
          <SectionHeader
            heading={title}
            subtext={subtitle}
            info={info}
            actions={action}
          />
          {/* Content fills whatever height is left so §4 stretch works. */}
          <div className="flex min-h-0 flex-1 flex-col">{children}</div>
        </>
      )}
    </section>
  )
}

export { SectionHeader }
export default SectionCard
