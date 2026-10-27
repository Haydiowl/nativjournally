import React from 'react'
import InfoHint from './InfoHint'

export interface SectionHeaderProps {
  /** Section heading. */
  heading: React.ReactNode
  /** One short line explaining what the section is for. */
  subtext?: React.ReactNode
  /**
   * Explanation shown by the shared info affordance. Supplying this renders one
   * shared `InfoHint` beside the heading (hover + click, dark popover).
   */
  info?: React.ReactNode
  /** Optional right-aligned control (button, dropdown, count, …). */
  actions?: React.ReactNode
  /**
   * Render the subtle divider beneath the header. Defaults to true. Turn it off
   * for tiny controls or nested sub-headings where a rule would add noise.
   */
  divider?: boolean
  className?: string
}

/**
 * The single heading pattern for major product sections (Phase 1 §5).
 *
 * Structure, consistently:
 *
 *     Heading
 *     Brief subtext
 *     --------------------------------   (subtle divider)
 *     main content
 *
 * The divider is `bg-line/70`, one pixel — present enough to separate sections,
 * light enough not to read as a heavy rule on the dark surface.
 *
 * This exists so sections stop hand-rolling their own heading/subtext/divider
 * variations. It is intentionally NOT applied to small controls, tiles or
 * inline rows — those do not need a section header.
 */
const SectionHeader: React.FC<SectionHeaderProps> = ({
  heading,
  subtext,
  info,
  actions,
  divider = true,
  className = '',
}) => (
  <div className={className}>
    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <h2 className="truncate text-[15px] font-semibold text-gray-900">{heading}</h2>
          {info}
        </div>
        {subtext && <p className="mt-0.5 text-xs leading-snug text-gray-500">{subtext}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
    {divider && <div className="mt-3 mb-3.5 h-px w-full bg-line/70" aria-hidden="true" />}
  </div>
)

export default SectionHeader