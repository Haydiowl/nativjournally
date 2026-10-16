import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'

export interface AnchoredPanel {
  open: boolean
  setOpen: (v: boolean) => void
  toggle: () => void
  close: () => void
  triggerRef: React.RefObject<HTMLButtonElement>
  wrapRef: React.RefObject<HTMLDivElement>
  panelRef: React.RefObject<HTMLDivElement>
  /** Fixed-position style for a panel rendered in a portal. */
  panelStyle: React.CSSProperties | null
}

const MARGIN = 8

/**
 * Anchored dropdown panel that escapes its parent's clipping context.
 *
 * The filter row scrolls horizontally on narrow viewports, and `overflow-x:
 * auto` also clips vertically — so a panel rendered inside the row is cut off
 * after the first few pixels. Rendering the panel in a portal with fixed
 * positioning keeps menus fully visible at every viewport while staying anchored
 * to its trigger.
 */
export function useAnchoredPanel(estimatedHeight = 300, minWidth = 240): AnchoredPanel {
  const [open, setOpenState] = useState(false)
  const [pos, setPos] = useState<React.CSSProperties | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  const place = useCallback(() => {
    const t = triggerRef.current
    if (!t) return
    const r = t.getBoundingClientRect()
    const vw = window.innerWidth
    const vh = window.innerHeight
    const width = Math.max(r.width, minWidth)
    // Measure the real panel when it exists so the flip decision uses the
    // actual height (a 300px estimate overflows short viewports); fall back to
    // the estimate before the panel has mounted.
    const measured = panelRef.current?.offsetHeight
    const height = measured && measured > 0 ? measured : estimatedHeight
    const spaceBelow = vh - r.bottom - MARGIN
    const spaceAbove = r.top - MARGIN
    const dropUp = spaceBelow < height && spaceAbove > spaceBelow
    let left = r.left
    if (left + width > vw - MARGIN) left = Math.max(MARGIN, vw - width - MARGIN)
    if (left < MARGIN) left = MARGIN
    setPos(dropUp
      ? { position: 'fixed', bottom: vh - r.top + 6, left, width, zIndex: 60 }
      : { position: 'fixed', top: r.bottom + 6, left, width, zIndex: 60 })
  }, [estimatedHeight, minWidth])

  useLayoutEffect(() => {
    if (!open) return
    place()
    // The panel only mounts after the first placement, so re-place once with
    // the measured height before paint to correct the flip decision.
    const id = requestAnimationFrame(() => place())
    return () => cancelAnimationFrame(id)
  }, [open, place])

  const close = useCallback(() => {
    setOpenState(false)
    triggerRef.current?.focus()
  }, [])

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (wrapRef.current?.contains(t) || panelRef.current?.contains(t)) return
      setOpenState(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
    }
    const reposition = () => place()
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey, true)
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
    }
  }, [open, close, place])

  return {
    open,
    setOpen: setOpenState,
    toggle: useCallback(() => setOpenState(o => !o), []),
    close,
    triggerRef,
    wrapRef,
    panelRef,
    panelStyle: pos,
  }
}