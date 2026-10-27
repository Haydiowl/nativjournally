import React from 'react'

interface ConfidenceDotsProps {
  value: [number, number] | null
  onChange: (value: [number, number] | null) => void
}

const LEVELS = 10

/**
 * Phase 4 §7 — confidence as a row of dots, matching the reference pattern
 * (`● ● ● ● ●`). Deliberately NOT stars, a slider, large pills or a percentage
 * dropdown.
 *
 * Inactive dots are rendered as a **stroke** (outline only); clicking, or any
 * level at or below the current one, fills the dot. Dots are sized generously so
 * the row reads at a glance.
 *
 * Confidence is still persisted as the existing `[min, max]` percentage range so
 * no data migration is needed: dot *N* maps to `[N*10 - 10, N*10]`.
 */
const ConfidenceDots: React.FC<ConfidenceDotsProps> = ({ value, onChange }) => {
  const level = value === null ? 0 : Math.round(((value[0] + value[1]) / 2) / 10)

  const pick = (n: number) => {
    if (n <= 0) { onChange(null); return }
    onChange([n * 10 - 10, n * 10])
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); pick(Math.min(LEVELS, level + 1)) }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); pick(Math.max(0, level - 1)) }
    if (e.key === 'Home') { e.preventDefault(); pick(0) }
    if (e.key === 'End') { e.preventDefault(); pick(LEVELS) }
    if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); onChange(null) }
  }

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Confidence"
      aria-valuemin={0}
      aria-valuemax={LEVELS}
      aria-valuenow={level}
      aria-valuetext={level === 0 ? 'Not set' : `${level} out of ${LEVELS}`}
      onKeyDown={onKeyDown}
      className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-2 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
    >
      <div className="flex items-center gap-1.5">
        {Array.from({ length: LEVELS }, (_, i) => {
          const n = i + 1
          const filled = n <= level
          return (
            <button
              key={n}
              type="button"
              aria-label={`Confidence ${n} of ${LEVELS}`}
              aria-pressed={n === level}
              onClick={() => pick(n)}
              // Inactive = stroke only; active/clicked = filled dot.
              className={[
                'h-5 w-5 rounded-full transition-all duration-150',
                filled
                  ? 'border-2 border-primary-500 bg-primary-500'
                  : 'border-2 border-gray-400 bg-transparent hover:border-primary-400 hover:bg-primary-500/15',
              ].join(' ')}
            />
          )
        })}
      </div>
      <span className="text-sm tabular-nums text-gray-700">
        {level === 0 ? '—' : `${level}/${LEVELS}`}
      </span>
    </div>
  )
}

export default ConfidenceDots
