import React from 'react'
import { Link } from 'react-router-dom'

const PRODUCT_LINKS = [
  { label: 'How it works', hash: '#how-it-works' },
  { label: 'Features', hash: '#features' },
  { label: 'Pricing', hash: '#pricing' },
  { label: 'FAQ', hash: '#faq' },
]

const APP_LINKS = [
  { label: 'Open the app', to: '/dashboard' },
  { label: 'Sign in', to: '/signin' },
]

/**
 * Footer — wordmark, quick menus, legal links to real routes, and a
 * trading-risk disclaimer. Only links that resolve somewhere real are
 * rendered (route links + same-page anchors).
 */
const Footer: React.FC = () => (
  <footer className="landing-footer mt-10">
    <div className="mx-auto grid max-w-6xl gap-12 px-5 py-16 sm:px-8 md:grid-cols-[2fr_1fr_1fr_1fr]">
      {/* Brand + tag */}
      <div>
        <Link to="/" className="flex w-fit items-center gap-2.5" aria-label="Monovise home">
          <img
            src="/images/monovies-mark.png"
            alt=""
            aria-hidden="true"
            draggable={false}
            className="h-8 w-auto select-none"
          />
          <span className="text-[17px] font-semibold tracking-tight text-zinc-100">Monovise</span>
        </Link>
        <p className="mt-4 max-w-xs text-[14px] leading-relaxed text-zinc-500">
          The trading journal for traders who'd rather build a process than chase results.
        </p>
      </div>

      {/* Quick menu — anchors within this page */}
      <nav aria-label="Product links">
        <h3 className="text-[13px] font-semibold uppercase tracking-widest text-zinc-500">Product</h3>
        <ul className="mt-4 space-y-2.5">
          {PRODUCT_LINKS.map(l => (
            <li key={l.hash}>
              <a href={l.hash} className="text-[14.5px] text-zinc-400">
                {l.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      {/* App links */}
      <nav aria-label="App links">
        <h3 className="text-[13px] font-semibold uppercase tracking-widest text-zinc-500">App</h3>
        <ul className="mt-4 space-y-2.5">
          {APP_LINKS.map(l => (
            <li key={l.to}>
              <Link to={l.to} className="text-[14.5px] text-zinc-400">
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      {/* Legal — real, deliberately implemented pages */}
      <nav aria-label="Legal links">
        <h3 className="text-[13px] font-semibold uppercase tracking-widest text-zinc-500">Legal</h3>
        <ul className="mt-4 space-y-2.5">
          <li><Link to="/privacy" className="text-[14.5px] text-zinc-400">Privacy policy</Link></li>
          <li><Link to="/terms" className="text-[14.5px] text-zinc-400">Terms of use</Link></li>
        </ul>
      </nav>
    </div>

    {/* Risk disclaimer + copyright */}
    <div className="border-t border-white/6">
      <div className="mx-auto max-w-6xl px-5 py-6 sm:px-8">
        <p className="text-[12.5px] leading-relaxed text-zinc-600">
          Risk disclaimer: Monovise is a record-keeping and review tool. Nothing
          on this page is investment advice, and Monovise does not guarantee
          outcomes or profitability from any trading approach. Trading involves
          risk of loss; evaluate every decision yourself.
        </p>
        <p className="mt-3 text-[12.5px] text-zinc-600">
          © {new Date().getFullYear()} Monovise
        </p>
      </div>
    </div>
  </footer>
)

export default Footer
