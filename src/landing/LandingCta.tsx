import React from 'react'
import { ArrowUpRight } from 'lucide-react'

/**
 * Marketing-only CTA components.
 *
 * Isolated from the app's Button on purpose: the landing needs pill-shaped
 * CTAs with an arrow affordance and its own focus ring, and Phase 3 will add
 * entrance animation hooks to these without touching the authenticated UI.
 */

interface CtaProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  to: string
  children: React.ReactNode
  arrow?: boolean
  glow?: boolean
  external?: boolean
}

export const LandingCtaPrimary: React.FC<CtaProps> = ({
  to, children, arrow = true, glow = false, external = false, className = '', ...rest
}) => (
  <a
    href={to}
    {...(external ? { target: '_blank', rel: 'noreferrer noopener' } : {})}
    className={[
      'landing-cta-primary',
      glow ? 'landing-cta-glow' : '',
      className,
    ].join(' ')}
    {...rest}
  >
    {children}
    {arrow && <ArrowUpRight className="h-[18px] w-[18px]" strokeWidth={2.25} aria-hidden="true" />}
  </a>
)

export const LandingCtaGhost: React.FC<CtaProps> = ({
  to, children, arrow = true, external = false, className = '', ...rest
}) => (
  <a
    href={to}
    {...(external ? { target: '_blank', rel: 'noreferrer noopener' } : {})}
    className={`landing-cta-ghost ${className}`}
    {...rest}
  >
    {children}
    {arrow && <ArrowUpRight className="h-[18px] w-[18px]" strokeWidth={2.25} aria-hidden="true" />}
  </a>
)

/** Inline arrow link (e.g. "Explore features ↗"). `to` may be a hash anchor. */
export const LandingLink: React.FC<CtaProps> = ({
  to, children, arrow = true, external = false, className = '', ...rest
}) => (
  <a
    href={to}
    {...(external ? { target: '_blank', rel: 'noreferrer noopener' } : {})}
    className={`landing-link ${className}`}
    {...rest}
  >
    {children}
    {arrow && <ArrowUpRight className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />}
  </a>
)
