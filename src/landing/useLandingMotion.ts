import { useEffect, useRef, useSyncExternalStore } from 'react'

/**
 * Phase 3 motion — one shared IntersectionObserver drives every
 * [data-landing-reveal] element on the landing page.
 *
 * Design rules honoured:
 * - one-time reveals (each element unobserved after its first intersection)
 * - element is revealed immediately if IntersectionObserver is unavailable
 * - reduced-motion users get content with no transform/entrance (CSS handles
 *   the visual side; the observer still fires and adds the same final class)
 * - the observer is created once per page mount and disconnected on unmount
 */
const subscribe = () => () => {}
const snapshot = () => typeof window !== 'undefined' &&
  typeof window.IntersectionObserver !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

export const useLandingReveal = <T extends HTMLElement>(rootRef: React.RefObject<T | null>) => {
  const reduced = useSyncExternalStore(subscribe, snapshot)
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    root.classList.add('landing-js') // scopes the pre-reveal hidden state
    const els = Array.from(root.querySelectorAll<HTMLElement>('[data-landing-reveal]'))
    if (typeof IntersectionObserver === 'undefined') {
      els.forEach(el => el.classList.add('landing-in'))
      return
    }
    const reveal = el => { el.classList.add('landing-in'); io.unobserve(el) }
    // Anchor jumps can scroll straight past sections without emitting an
    // intersection event for them. Any pending observer callback doubles as
    // a sweep point: elements fully above the current viewport are revealed.
    const sweepPassed = () => {
      const vh = window.innerHeight
      els.forEach(el => {
        if (el.classList.contains('landing-in')) return
        if (el.getBoundingClientRect().bottom < 0) reveal(el)
      })
    }
    const io = new IntersectionObserver(
      entries => {
        for (const e of entries) {
          const el = e.target as HTMLElement
          if (e.isIntersecting || e.boundingClientRect.bottom < 0) reveal(el)
        }
        sweepPassed()
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.12 },
    )
    els.forEach(el => io.observe(el))
    return () => io.disconnect()
  }, [rootRef])
  return reduced
}

/**
 * Bounded pointer-depth for the hero composition (desktop pointers only).
 * ≤ 7px translation, damped by a CSS transition; never touches rotation, so
 * screenshot content is never distorted. Disabled for touch/coarse pointers
 * and reduced-motion users. Clicks are unaffected (transform only).
 */
export const useHeroDepth = () => {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const fine = window.matchMedia('(pointer: fine)').matches
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!fine || reduced) return
    let raf = 0
    const onMove = (e: MouseEvent) => {
      if (raf) return
      raf = requestAnimationFrame(() => {
        raf = 0
        const r = el.getBoundingClientRect()
        const dx = ((e.clientX - r.left) / r.width - 0.5) * 2  // -1..1
        const dy = ((e.clientY - r.top) / r.height - 0.5) * 2
        el.style.setProperty('--px', `${(dx * 7).toFixed(1)}px`)
        el.style.setProperty('--py', `${(dy * 5).toFixed(1)}px`)
      })
    }
    const onLeave = () => {
      el.style.setProperty('--px', '0px')
      el.style.setProperty('--py', '0px')
    }
    el.addEventListener('mousemove', onMove)
    el.addEventListener('mouseleave', onLeave)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      el.removeEventListener('mousemove', onMove)
      el.removeEventListener('mouseleave', onLeave)
    }
  }, [])
  return ref
}

/** Live reduced-motion preference (cheap enough to read per interaction). */
export const prefersReducedMotion = (): boolean =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Shared smooth-scroll helper for every landing anchor interaction.
 * Falls back to an instant jump under reduced motion; after scrolling,
 * moves focus to the section heading so keyboard users stay in context.
 */
export const scrollToSection = (hash: string): boolean => {
  const el = document.getElementById(hash.slice(1))
  if (!el) return false
  el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
  el.setAttribute('tabindex', '-1')
  el.focus({ preventScroll: true })
  history.replaceState(null, '', hash)
  return true
}
