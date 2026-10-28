import React from 'react'
import { Link } from 'react-router-dom'
import { LandingCtaPrimary, LandingCtaGhost } from './LandingCta'
import { useHeroDepth } from './useLandingMotion'

/**
 * Hero: badge → three-part headline → subcopy → CTAs → the approved
 * Phase-1 product composition. Content renders statically before any
 * animation (Phase 3 adds motion hooks without gating visibility).
 */
const Hero: React.FC = () => {
  // Bounded pointer depth (desktop pointers only; see hook)
  const stageRef = useHeroDepth()
  return (
  <section
    id="hero"
    className="relative mx-auto max-w-6xl px-5 pb-10 pt-40 sm:px-8 sm:pt-44 text-center"
  >
    <p className="landing-badge landing-hero-fade">
      <span className="landing-pill-dot" aria-hidden="true" />
      All-in-One Trading Journal
    </p>

    <h1 className="landing-h1 mx-auto mt-7 max-w-4xl landing-hero-fade" style={{ animationDelay: '90ms' }}>
      Journal every trade.
      <br />
      Understand your edge.
      <br />
      Trade with a process.
    </h1>

    <p className="landing-subcopy mx-auto mt-6 max-w-xl landing-hero-fade" style={{ animationDelay: '180ms' }}>
      Monovise helps traders record every decision, review performance honestly,
      and spot the patterns that repeat across the journal — one disciplined
      process, one workspace.
    </p>

    <div className="mt-9 flex flex-wrap items-center justify-center gap-4 landing-hero-fade" style={{ animationDelay: '270ms' }}>
      <LandingCtaPrimary to="/dashboard" glow>Get started</LandingCtaPrimary>
      <LandingCtaGhost to="#how-it-works">Explore features</LandingCtaGhost>
    </div>

    <p className="mx-auto mt-6 text-sm text-zinc-500 landing-hero-fade" style={{ animationDelay: '380ms' }}>
      Free to try in your browser. Your journal lives locally — nothing to install.
    </p>

    {/* Approved Phase-1 composition. Explicit dimensions prevent layout
        shift; fetchPriority keeps the hero image ahead of below-fold media. */}
    <div className="relative mx-auto mt-16 max-w-5xl landing-hero-stage" ref={stageRef}>
      <img
        src="/marketing/hero-composition-1600.webp"
        srcSet="/marketing/hero-composition-1600.webp 1600w, /marketing/hero-composition.webp 3200w"
        sizes="(max-width: 1600px) 100vw, 1600px"
        width={1600}
        height={940}
        fetchPriority="high"
        decoding="async"
        data-hero-shot
        alt="Monovise trading journal dashboard showing account balance, profit goal progress, win rate and key performance cards"
        className="landing-shot landing-hero-shot !rounded-2xl"
      />
    </div>

    {/* Secondary pointer to the app for readers who scrolled past the CTAs */}
    <p className="mt-8 text-sm text-zinc-500">
      Already journaling here?{' '}
      <Link to="/dashboard" className="font-semibold text-blue-400 hover:text-blue-300">
        Open your dashboard
      </Link>
      {' '}— sign-in and data stay on this device.
    </p>
  </section>
)
}

export default Hero
