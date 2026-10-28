import React from 'react'
import { Link } from 'react-router-dom'
import { LandingCtaPrimary, LandingCtaGhost } from './LandingCta'
import { useHeroDepth } from './useLandingMotion'

/**
 * Hero: badge → three-part headline → subcopy → CTAs → layered product
 * composition. The composition is built in DOM (not a baked image): a soft
 * blue glow radiates from behind the primary dashboard while two tilted
 * support screenshots peek out from behind it and a KPI card floats at the
 * front-left — depth without an enclosing frame. Content renders statically
 * before any animation; reduced motion keeps every layer visible (unlit).
 * All screenshots are authentic Monovise captures with Monovise branding.
 */
const Hero: React.FC = () => {
  // Bounded pointer depth (desktop pointers only; see hook)
  const stageRef = useHeroDepth()
  return (
  <section
    id="hero"
    className="relative mx-auto max-w-6xl px-5 pb-10 pt-40 sm:px-8 sm:pt-44 text-center"
  >
    {/* Radiating glow behind the composition. Decorative; sits behind all
        product layers and above the page background only. */}
    <div className="landing-hero-glow" aria-hidden="true">
      <i className="landing-glow-core" />
      <i className="landing-glow-mid" />
      <i className="landing-glow-wide" />
    </div>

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
      <LandingCtaGhost to="#features">Explore features</LandingCtaGhost>
    </div>

    <p className="mx-auto mt-6 text-sm text-zinc-500 landing-hero-fade" style={{ animationDelay: '380ms' }}>
      Free to try in your browser. Your journal lives locally — nothing to install.
    </p>

    {/* Layered product composition (explicit dimensions on every layer
        prevent layout shift; fetchPriority keeps the hero image ahead of
        below-fold media). */}
    <div className="relative mx-auto mt-16 max-w-5xl pb-[10%] landing-hero-stage" ref={stageRef}>
      {/* Back layer — analytics, tilted right, peeking past the main edge */}
      <img
        src="/marketing/analytics.webp"
        width={3200}
        height={2000}
        fetchPriority="low"
        decoding="async"
        alt=""
        aria-hidden="true"
        className="landing-hero-side-r absolute left-[62%] top-[14%] w-[40%] max-w-none"
      />
      {/* Back layer — trade logs, tilted left */}
      <img
        src="/marketing/trade-logs.webp"
        width={3200}
        height={2000}
        fetchPriority="low"
        decoding="async"
        alt=""
        aria-hidden="true"
        className="landing-hero-side-l absolute right-[64%] top-[22%] w-[40%] max-w-none"
      />
      {/* Primary dashboard — dominates the composition */}
      <img
        src="/marketing/dashboard.webp"
        srcSet="/marketing/dashboard.webp 3200w"
        sizes="(max-width: 1024px) 100vw, 1024px"
        width={3200}
        height={2000}
        fetchPriority="high"
        decoding="async"
        data-hero-shot
        alt="Monovise trading journal dashboard showing account balance, profit goal progress, win rate and key performance cards"
        className="landing-hero-main relative z-[2] mx-auto block w-[88%] rounded-2xl"
      />
      {/* Foreground float — KPI quad card, tilted left, overlapping */}
      <img
        src="/marketing/crop-kpi-quad.webp"
        width={1204}
        height={800}
        loading="lazy"
        decoding="async"
        alt="Close-up of Monovise KPI cards: profit factor, expected value, total fees and best day"
        className="landing-hero-float absolute bottom-[-3%] left-[1%] z-[3] w-[30%] max-w-none"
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
