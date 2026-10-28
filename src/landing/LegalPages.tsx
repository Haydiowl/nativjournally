import React from 'react'
import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'

/**
 * Shared shell for the deliberately implemented legal pages. Copy stays
 * factual and short; CONTENT FLAG (D8): final legal text should be reviewed
 * with the real service terms before public launch.
 */
const LegalPage: React.FC<{
  title: string
  children: React.ReactNode
}> = ({ title, children }) => (
  <div className="landing-legal pb-24 pt-40">
    <div className="mx-auto max-w-2xl px-5 sm:px-8">
      <Link to="/" className="landing-link text-[15px]">
        <ArrowLeft className="mr-1 h-4 w-4" aria-hidden="true" />
        Back to the landing page
      </Link>
      <h1 className="landing-h2 mt-8">{title}</h1>
      <div className="mt-8 space-y-5 text-[15px] leading-relaxed text-zinc-400 [&_h2]:!text-[17px] [&_h2]:!font-semibold [&_h2]:!text-zinc-200 [&_h2]:!tracking-tight [&_h2]:!pt-3">
        {children}
      </div>
      <p className="mt-10 text-[12.5px] text-zinc-600">
        Last updated: October 2026 · © {new Date().getFullYear()} Monovise
      </p>
    </div>
  </div>
)

export const PrivacyPage: React.FC = () => (
  <LegalPage title="Privacy policy">
    <h2>What Monovise stores</h2>
    <p>
      Monovise keeps your trading journal, goals, portfolios, and settings
      locally in your own browser — in its local storage and indexed databases.
      Your trading records are not uploaded to a registry or account database
      by this product, and there is no third-party analytics tracking of your
      entries.
    </p>
    <h2>Account on this device</h2>
    <p>
      The sign-in screen on this device is a local session flag, not a hosted
      account. Signing out keeps your data stored on the device; signing back
      in restores your view of it.
    </p>
    <h2>Leaving with your data</h2>
    <p>
      You can export your trades to CSV from the app at any time, or clear the
      product's local storage yourself via your browser controls — the choice
      stays with you.
    </p>
  </LegalPage>
)

export const TermsPage: React.FC = () => (
  <LegalPage title="Terms of use">
    <h2>What Monovise is</h2>
    <p>
      Monovise is a record-keeping and review tool for traders. It lets you log
      trades and decisions, compute performance statistics from your entries,
      and review recurring patterns. It does not execute orders, connect to a
      brokerage, or manage money.
    </p>
    <h2>No investment advice</h2>
    <p>
      Nothing in the product or on this website is investment, tax, or legal
      advice, and no outcome or profitability is promised for any trading
      approach. Trading involves a risk of loss; you remain responsible for
      your own decisions.
    </p>
    <h2>Your responsibilities</h2>
    <p>
      Use the product for lawful purposes, keep accurate records, and remember
      that journal data is stored on the device you use — back up anything you
      don't want to lose (exports are available in-app).
    </p>
    <h2>Changes</h2>
    <p>
      These terms may be updated as the product ships new functionality. The
      latest version is always available on this page.
    </p>
  </LegalPage>
)
