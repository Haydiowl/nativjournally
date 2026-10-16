import React, { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Info } from 'lucide-react'

interface InfoHintProps {
  /** The explanation shown on hover and on click. Keep it to one short sentence. */
  content: React.ReactNode
  /** Accessible name for the trigger when `content` is not plain text. */
  label?: string
  className?: string
  align?: 'left' | 'right'
  hoverDelay?: number
}

/**
 * The one shared "what is this section?" affordance for the whole application.
 *
 * Phase 2 §6 requires the interaction to genuinely work on BOTH hover and click,
 * so this is a real button with `aria-expanded` rather than a decorative icon or
 * a bare `title` attribute (native titles only appear on hover, cannot be
 * clicked, and are inconsistently styled).
 *
 * - Hover / keyboard focus opens it after a short delay.
 * - Click pins it open (and closes it again), so touch users and keyboard users
 *   get the same explanation.
 * - Escape, a click outside, or blur closes it.
 */
const InfoHint: React.FC<InfoHintProps> = ({
  content,
  label = 'More information',
  className = '',
  align = 'left',
  hoverDelay = 120,
}) => {
  const [pinned, setPinned] = useState(false)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const wrapRef = useRef<HTMLSpanElement>(null)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const popoverId = useId()

  const clearTimer = () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  const close = useCallback(() => {
    clearTimer()
    setPinned(false)
    setHovered(false)
    setFocused(false)
  }, [])

  useEffect(() => clearTimer, [])

  useEffect(() => {
    if (!pinned) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setPinned(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onDown)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onDown)
    }
  }, [pinned, close])

  const scheduleOpen = () => {
    clearTimer()
    timerRef.current = setTimeout(() => setHovered(true), hoverDelay)
  }

  const cancelOpen = () => {
    clearTimer()
    setHovered(false)
  }

  const open = pinned || hovered || focused

  return (
    <span ref={wrapRef} className={`relative inline-flex ${className}`}>
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? popoverId : undefined}
        onClick={e => {
          e.stopPropagation()
          clearTimer()
          setHovered(false)
          setPinned(p => !p)
        }}
        onMouseEnter={scheduleOpen}
        onMouseLeave={cancelOpen}
        onFocus={() => { clearTimer(); setFocused(true) }}
        onBlur={e => {
          // Keep it open if focus moved into the popover itself.
          if (!wrapRef.current?.contains(e.relatedTarget as Node)) setFocused(false)
        }}
        className="-m-0.5 inline-flex cursor-help items-center rounded-full p-0.5 text-gray-500 transition-colors hover:text-primary-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
      >
        <Info className="h-3 w-3" aria-hidden="true" />
      </button>

      {open && (
        <span
          id={popoverId}
          role="tooltip"
          className={[
            'absolute top-full z-50 mt-1.5 w-max max-w-[16rem] rounded-lg border border-line',
            'bg-[#1C1E23] px-2.5 py-1.5 text-[11px] font-normal leading-snug text-[#E5E7EB] shadow-xl',
            'whitespace-normal',
            align === 'right' ? 'right-0' : 'left-0',
          ].join(' ')}
        >
          {content}
        </span>
      )}
    </span>
  )
}

export default InfoHint