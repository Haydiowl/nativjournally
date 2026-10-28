import React, { useEffect, useRef } from 'react'
import LandingNav from './LandingNav'
import { useLandingReveal } from './useLandingMotion'
import Hero from './Hero'
import HowItWorks from './HowItWorks'
import Showcase from './Showcase'
import Features from './Features'
import Comparison from './Comparison'
import InAction from './InAction'
import Pricing from './Pricing'
import Faq from './Faq'
import ClosingCta from './ClosingCta'
import Footer from './Footer'
import './landing.css'

/**
 * Route map (approved Phase-0 plan):
 *   /          → this marketing landing page (public, no app shell/gate)
 *   /dashboard → the trading app's former index
 *   /signin    → the existing sign-in screen, exposed publicly for the nav
 *   /privacy, /terms → deliberately implemented legal pages (footer links)
 *
 * Everything here renders inside its own `.landing` scope so app utilities
 * and theming are never affected; app routes load through App.tsx as before.
 */
const LandingPage: React.FC = () => {
  // Phase 3: one shared observer for all scroll reveals; the returned flag
  // confirms reduced motion (handled visually in landing.css).
  const rootRef = useRef<HTMLDivElement>(null)
  useLandingReveal(rootRef)

  // Per-route SEO basics without touching the shared index.html semantics.
  useEffect(() => {
    document.title = 'Monovise — Journal every trade. Understand your edge.'
    document
      .querySelector('meta[name="description"]')
      ?.setAttribute(
        'content',
        'Monovise is a trading journal and review workspace: record every trade and decision, review performance, and spot the patterns that repeat.',
      )
    return () => { document.title = 'Monovise - Trading Journal' }
  }, [])

  // Smooth-scroll for in-page anchors rendered inside landing components
  // (e.g. hero secondary CTA, footer quick menu) — the nav handles its own.
  const onClick = (e: React.MouseEvent) => {
    const anchor = (e.target as HTMLElement).closest('a[href^="#"]:not([href="#"])')
    if (!anchor) return
    const el = document.getElementById(anchor.getAttribute('href')!.slice(1))
    if (el) {
      e.preventDefault()
      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
      history.replaceState(null, '', anchor.getAttribute('href')!)
    }
  }

  return (
    <div className="landing" onClickCapture={onClick} ref={rootRef}>
      <a
        href="#hero"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-black"
      >
        Skip to content
      </a>
      <LandingNav />
      <main>
        <Hero />
        <HowItWorks />
        <Showcase />
        <Features />
        <Comparison />
        <InAction />
        <Pricing />
        <Faq />
        <ClosingCta />
      </main>
      <Footer />
    </div>
  )
}

export default LandingPage
