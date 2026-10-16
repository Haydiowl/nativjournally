import React, { useRef, useState, useCallback } from 'react'

interface ConfidenceSliderProps {
  value: [number, number] | null
  onChange: (value: [number, number] | null) => void
}

const PILLARS = [0, 33.33, 66.66, 100]

const ConfidenceSlider: React.FC<ConfidenceSliderProps> = ({ value, onChange }) => {
  const trackRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState<'min' | 'max' | null>(null)
  const enabled = value !== null

  const pctFromEvent = useCallback((clientX: number) => {
    const track = trackRef.current
    if (!track) return 0
    const rect = track.getBoundingClientRect()
    const pct = ((clientX - rect.left) / rect.width) * 100
    return Math.min(100, Math.max(0, Math.round(pct)))
  }, [])

  const handleDoubleClick = () => {
    onChange(enabled ? null : [0, 100])
  }

  const handlePointerDown = (which: 'min' | 'max') => (e: React.PointerEvent) => {
    if (!enabled) return
    e.stopPropagation()
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    setDragging(which)
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragging || !value) return
    const pct = pctFromEvent(e.clientX)
    if (dragging === 'min') {
      onChange([Math.min(pct, value[1]), value[1]])
    } else {
      onChange([value[0], Math.max(pct, value[0])])
    }
  }

  const handlePointerUp = () => setDragging(null)

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!enabled || !value) return
    const step = e.shiftKey ? 10 : 5
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault()
      onChange([value[0], Math.max(value[0], value[1] - step)])
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault()
      onChange([value[0], Math.min(100, value[1] + step)])
    } else if (e.key === 'Home') {
      e.preventDefault()
      onChange([value[0], value[0]])
    } else if (e.key === 'End') {
      e.preventDefault()
      onChange([value[0], 100])
    }
  }

  const handleTrackClick = (e: React.MouseEvent) => {
    if (!enabled || dragging) return
    const pct = pctFromEvent(e.clientX)
    if (!value) return
    const distMin = Math.abs(pct - value[0])
    const distMax = Math.abs(pct - value[1])
    if (distMin <= distMax) onChange([pct, value[1]])
    else onChange([value[0], pct])
  }

  const min = value?.[0] ?? 0
  const max = value?.[1] ?? 0

  return (
    <div onDoubleClick={handleDoubleClick} className="select-none">
      <div
        ref={trackRef}
        role="slider"
        tabIndex={enabled ? 0 : -1}
        aria-label="Confidence level"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={enabled ? max : undefined}
        aria-valuetext={enabled ? `${min} to ${max}` : undefined}
        aria-disabled={!enabled}
        onClick={handleTrackClick}
        onKeyDown={handleKeyDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        className="relative h-1.5 cursor-pointer rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
      >
        <div className={`absolute inset-0 rounded-full ${enabled ? 'bg-gray-700' : 'bg-gray-800'}`} />
        {enabled && (
          <div
            className="absolute h-1.5 rounded-full bg-blue-500"
            style={{ left: `${min}%`, width: `${max - min}%` }}
          />
        )}
        {PILLARS.map(pos => (
          <div
            key={pos}
            className="absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gray-600"
            style={{ left: `${pos}%` }}
          />
        ))}
        {enabled ? (
          <>
            <div
              onPointerDown={handlePointerDown('min')}
              className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full bg-blue-500 shadow"
              style={{ left: `${min}%` }}
            />
            <div
              onPointerDown={handlePointerDown('max')}
              className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 cursor-pointer rounded-full bg-blue-500 shadow"
              style={{ left: `${max}%` }}
            />
          </>
        ) : (
          <div
            className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gray-500"
            style={{ left: '0%' }}
          />
        )}
      </div>
      <div className="mt-2 flex justify-between text-xs text-gray-500">
        <span>Very low</span>
        <span>Neutral</span>
        <span>Very high</span>
      </div>
    </div>
  )
}

export default ConfidenceSlider
