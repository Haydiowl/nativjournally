# Monovise — Provisional Business Content Drafts

**Status: DRAFT — for owner review. Nothing in this document has been
approved or published.** The public landing page keeps its honest
"content pending" states until the owner signs off section by section.

Compiled 2026-10-28 · branch `feature/monovise-landing` (post-`6e1fbfa`).

---

## 1. Registration / Get Started destination (current + future)

**Current implementation (verified):** no registration route exists. Sign-in
is a local session flag (`nativjournal:session`); there is no account system,
no hosted auth, no email verification.

| CTAs | Destination today | Replace-with when launched |
|---|---|---|
| Nav / hero / pricing / closing "Get started" (×6 components) | `/dashboard` | point every CTA at `src/landing/*` constant `GET_STARTED_HREF` when registration ships |
| Footer "Open the app" | `/dashboard` | unchanged |

Recommended refactor (safe now): define
`src/landing/destinations.ts` exporting
`export const GET_STARTED_HREF = '/dashboard'` and
`export const SIGNIN_HREF = '/signin'`, and reference the constants from every
CTA so the future switch is a one-line change.

**Registration requirements if launched (documented for later, not built):**
hosted accounts (email + password or OAuth), server-side session with her,
acceptance of the final Terms + Privacy Policy at sign-up, a `POST /register`
endpoint, admin "Users" module wiring (currently an honest placeholder), and
data migration for journals stored in device-local storage. No code exists
for any of this today.

---

## 2. Proposed pricing (DRAFT — awaiting approval)

Proposal built strictly from implemented features. No market research, no
competitor data, no demand claims — positioning below is the owner's call.

| | Free — $0 | Pro — **$12/mo** or **$120/yr** | Premium — **$29/mo** or **$290/yr** |
|---|---|---|---|
| Positioning | try the journal habit | the working trader's daily driver | depth for strategy reviewists |
| Trade logging + post-trade journal | ✅ | ✅ | ✅ |
| Trade Logs table + calendar | limited recent history | ✅ | ✅ |
| Core KPIs (P&L, win rate, R:R, profit factor) | ✅ basic set | ✅ full | ✅ full |
| CSV export | ✅ | ✅ | ✅ |
| CSV import (template-based) | — | ✅ | ✅ |
| Goals tracking | 1 active goal | unlimited | unlimited |
| Portfolios | 1 | unlimited | unlimited |
| My Edge patterns view | — | ✅ | ✅ |
| Screenshot trade import (AI-assisted) | — | ✅ | ✅ |
| Extended analytics ranges + Rule reminders | — | — | ✅ |
| Support | community-free (docs) | email support | priority email support |

- Annual = "2 months free" only if the owner approves those numbers; the
  math above is internally consistent ($12×12=$144 → $120 is 2 months;
  $29×12=$348 → $290 is exactly 2 months + a rounding choice the owner must
  bless, since $290 is slightly **less** than 2 free months of $29).
- Feature tiering (gating) is **not implemented** anywhere — the app today
  has no plan checks. If these tiers are approved, a gating decision and
  (much later) a billing integration are separate projects.
- No billing toggle or checkout has been added, per the rules.

**Files that would change on approval:** `src/landing/Pricing.tsx` (replace
flag card with the two/three plan cards + keyboard-accessible toggle),
`src/landing/landing.css` (toggle + plan-card styles), marketing copy in
`src/landing/LandingPage.tsx` FAQ item 6, and the seeded demo profile label
in `src/store/useTradeStore.ts` (role: 'Premium') only if tiering lands.

---

## 3. Contact & support email addresses (DRAFT — unverified)

**Audit result — every occurrence of the old "@monovies.com" addresses:**

| File | Line | Address | Context |
|---|---|---|---|
| `src/components/settings/Billing.tsx` | 62 | `support@monovies.com` | Billing support mailto link |
| `src/components/settings/Billing.tsx` | 81 | `sales@monovies.com` | Premium plan enquiry mailto |

(These are the only two occurrences in the codebase; the admin panel and
support intake use in-app queueing, not email.)

**Recommendation:** `support@monovise.com` (support + billing), 
`sales@monovise.com` (enquiries). **Verification status: NOT VERIFIED —
mailbox existence unconfirmed.** No DNS/MX check performed or possible from
here. Nothing should be published until the owner confirms the mailboxes
receive mail — the landing footer intentionally has no contact link today.

**Safe migration plan once confirmed:**
1. Update `Billing.tsx` mailtos to the confirmed addresses (display strings,
   no logic).
2. Optionally add one footer contact link to `src/landing/Footer.tsx`.
3. Point the contact row of the FAQ + legal drafts at the same addresses.

---

## 4. Draft Privacy Policy (DRAFT — not reviewed)

### 4.1 Facts the draft is based on (implementation-verified)
- Trading data, journals, goals, portfolios, settings: stored locally in the
  browser (localStorage `nativjournal:*` keys + IndexedDB `nativjournal-media`
  for attached screenshot images). No upload of trade/journal content.
- No account system: the in-app profile (name/email) and the sign-in flag are
  local-only.
- Product analytics: `POST /api/analytics/ingest` sends only whitelisted
  counts (app_opened, trade_created/updated/deleted,
  journal_entry_created/updated, goal_created/updated) with a random
  UUID device id and idempotency keys. No name, email, IP, user agent,
  journal text, or trade details. The device id survives sign-out by design
  (documented in `src/lib/analytics/track.ts`).
- Feedback/requests: `POST /api/support/intake` exists server-side (rate
  limited, admin-queue) but is **not wired to any UI** in this build.
- AI-assisted import (optional feature): screenshot math the user submits is
  sent base64 to **OpenRouter** `https://openrouter.ai/api/v1` for field
  extraction (`/api/extract-trade`, `/api/verify-trade-prices`); requires a
  server-side `OPENROUTER_API_KEY`. Third-party processing applies.
- Public announcements feed: `GET /api/announcements` (read-only).
- Admin panel: operator password + HMAC session cookie; admin data lives in
  server files. No end-user data is exposed to the public.

### 4.2 The draft text

> # Privacy Policy — DRAFT (pending owner + legal review)
>
> **Draft status:** This is a provisional draft prepared for review. It has
> not been reviewed by counsel and is not the final policy.
>
> **What we collect**
>
> *Content you create.* Your trades, journal entries, goals, portfolios,
> reminders, and settings are stored locally in your own browser. Monovise
> does not upload this content to our servers.
>
> *Attached images.* Screenshot images you attach to journal entries or use
> for trade import are stored in your browser's local database and sent to a
> server only when you explicitly use the assisted-import feature (see
> "AI-assisted import" below).
>
> *Usage events.* When you use the app, Monovise records anonymous usage
> counts — for example "a trade was created". These events carry a random
> identifier for your device and no personal information: your name or email
> are not transmitted, journal text is not transmitted, and trade details
> such as symbols, sizes, or P&L are not transmitted. This lets us measure
> honest daily and weekly usage without reading anyone's journal.
>
> *Local profile.* The display name and email you optionally enter for your
> local profile are saved in your browser only and never transmitted by
> Monovise.
>
> **AI-assisted import**
>
> If you choose the screenshot-import flow, the image you submit is sent to
> our server, which forwards it to an AI provider (currently OpenRouter) to
> extract trade fields. Images and extracted data are processed by that
> provider under its own terms; we recommend that you avoid submitting
> images containing personal or account information that isn't needed for
> the import. We do not store the submitted image server-side (the image
> remains in your browser).
> *FLAG — needs confirmation: whether the extraction request/response is
> logged, for how long, and OpenRouter's zero-data-retention status.*
>
> **Sign-in and accounts**
>
> This version of Monovise uses a local sign-in state, not hosted accounts.
> No password or credential is created, stored, or transmitted by the
> product. Your data never leaves your device because of account actions;
> signing out does not delete anything.
>
> **Cookies and local storage**
>
> Monovise uses browser local storage (not tracking cookies) to keep your
> journal, preferences, theme choice, and the anonymous usage identifier.
> Clearing your browser's storage removes your journal irreversibly — export
> to CSV first if you want a copy.
>
> **Data retention & deletion**
>
> Your journal data exists only on your device until you delete it. You can
> delete individual entries in the app, export everything to CSV, or clear
> the product's storage via your browser settings at any time. Anonymous
> usage events on our server may reasonably persist for aggregate auditing;
> *FLAG — retention window requires an owner decision.*
>
> **Service providers**
>
> OpenRouter (AI field extraction, optional feature). Hosting provider of
> the Monovise website. *FLAG — owner to confirm hosting provider and any
> future providers.*
>
> **Security**
>
> Your trading data is never transmitted or stored centrally by this
> product, so the primary security control is your own device. The admin
> console is protected by a server-verified session; we don't claim
> certifications we don't hold.
>
> **Children**
>
> Monovise is not directed at children under 13, and we do not knowingly
> collect personal information from children.
>
> **International transfers**
>
> AI-assisted import requests may be processed outside your country by our
> AI provider. *FLAG — depends on final AI provider and hosting region.*
>
> **Changes**
>
> This draft will be replaced by the final reviewed policy; material changes
> will be noted on this page.
>
> **Contact** — [requires confirmed mailbox].

---

## 5. Draft Terms of Service (DRAFT — not reviewed)

> # Terms of Use — DRAFT (pending owner + legal review)
>
> **Draft status:** provisional; sections marked ⛔ require owner decisions.
>
> **The service.** Monovise is a software tool for recording and reviewing
> your own trading activity: journaling, performance statistics computed
> from your entries, goal and portfolio tracking, and pattern-recognition
> views. Trading is *not* part of the service: Monovise does not place
> orders, hold money, connect to brokers, or advise.
>
> ⛔ **Legal entity & governing law.** The operating entity, jurisdiction,
> governing law, and dispute-resolution forum require owner input. (Suggested
> placeholder direction: owner's local jurisdiction; arbitration TBD.)
>
> **Eligibility.** You must be old enough to form a binding contract in your
> jurisdiction (minimum 18 or your jurisdiction's age of majority).
>
> **Your content.** Everything you journal belongs to you. You're
> responsible for keeping backups (CSV export exists); we can't recover
> device-local data you've cleared.
>
> **Acceptable use.** No attempts to break, overload, or access restricted
> parts of the service (including the admin console); no unlawful use; don't
> submit malware through the import flows.
>
> **Service availability & changes.** The product may change as features
> ship and improve; core journaling and analytics will not be removed
> casually. No uptime SLA is promised in this draft.
>
> ⛔ **Subscriptions & payments.** No billing exists yet. When plans are
> approved, this section will state tier names, prices, billing periods, and
> the refund policy. No refund or renewal commitment is made in this draft.
>
> ⛔ **Termination & refunds.** TBD with subscriptions; until billing exists,
> access is limited only by the product's own technical means.
>
> **Intellectual property.** The Monovise name, interface, and code remain
> the property of their owner. Your journal content is yours, as above.
>
> **Disclaimers.** The service is provided "as is". **Not investment,
> tax, or legal advice. No outcome or profit is promised.** Statistics are
> only as good as the entries you record. See the Trading Risk Disclaimer.
>
> **Limitation of liability.** To the maximum extent permitted by law,
> the operator's aggregate liability arising from use of the service is
> limited to the amount you paid for it in the 12 months before the claim
> (which, until billing exists, is $0); we're not liable for lost profits,
> trading losses, or data loss from clearing your browser storage.
>
> **Changes & contact.** Terms updates will be posted on this page; contact
> — [requires confirmed mailbox].

---

## 6. Draft Trading Risk Disclaimer (DRAFT)

**Short form (landing-page footer, replacing the current one):**

> Monovise is a journaling, analytics, and review tool — not a broker,
> investment adviser, or financial adviser. It does not guarantee trading
> profits or outcomes, and past performance recorded in the journal does not
> guarantee future results. Trading stocks, futures, options, forex,
> cryptocurrencies, and other instruments involves substantial risk of loss
> and is not suitable for every investor. You're responsible for your own
> trading decisions and risk management. Full legal notice: /terms

Asset classes listed = what the product can record generically (any
symbol/size/entry/exit trade). Verified: position calculator is
instrument-agnostic; no per-market features in the app. Keep the "full legal
notice" link pointing to `/terms` (exists).

---

## 7. Proposed FAQ additions (drafts where new)

Existing 6 FAQ answers (already live) stay. Draft additions, all
implementation-verified:

1. **"How is Monovise different from a spreadsheet?"** — A spreadsheet can
   store trades; it can't *remember why you took them or review them with
   you*. Monovise pairs each trade with pre/post-trade notes, computes the
   KPIs automatically (win rate, R:R, profit factor, fees, best/worst days —
   spreadsheet recreations are manual), tracks goals with visual progress,
   and distills recurring patterns in My Edge. You export to CSV whenever
   you want — so you're never locked out of your own data.
2. **"What happens when I sign out?"** — the local profile and data are
   untouched; sign back in and everything is where it was. (Matches the
   sign-in screen copy already shipped.)
3. **"Can two people share one journal?"** — Not in this version; the
   journal is per-browser. Flag if a sharing/multi-device sync feature is
   on the roadmap — that would also require the future account system.
4. **"What are rule reminders?"** — the app's Key Reminders panel lets you
   write the trading rules you want to see before every session ("risk ≤1%",
   "no revenge trades"), which the dashboard shows at a glance.
5. **"Is Monovise free?"** — No plans are published yet; the current app is
   free to access in your browser. (Update once D3 lands.)

Footer wording (draft): current tagline stands; once pricing is approved
add "Free plan available" only if Free tier is actually gated in.

---

## 8. Missing business facts only the owner can confirm

1. Legal entity name, registration, address, jurisdiction/governing law.
2. Real mailboxes (support@ / sales@ / billing@) and verification.
3. Final pricing approval (tier gating choices + annual price rounding).
4. Hosting provider + region (privacy policy "Service providers").
5. AI provider data-retention posture (OpenRouter logs / ZDR status) and
   whether extraction logs persist.
6. admin analytics event retention window.
7. Roadmap facts: multi-device sync, sharing, priority-support promise.
8. Brand/legal wordmark decision (`public/images/monovies-logo.png`).

---

## 9. Safe-to-implement now vs wait-for-approval

**Can safely ship now (facts, no invented claims):**
- FAQ additions §7.1–7.5 (verified functionality)
- Risk disclaimer short form (§6) into `src/landing/Footer.tsx`
- `docs/` drafts as internal planning docs (this file)
- `src/landing/destinations.ts` refactor (no behavior change)

**Must wait for approval before publishing:**
- Pricing cards/toggle (D3)
- Any mailto link (unverified mailboxes)
- Privacy/Terms full text (needs owner + legal review)
- Any contact form (no working submission mechanism)
- Any "coming soon" feature promises (sync, multi-user, priority support)

---

## 10. Exact file-to-modify map (on approval)

| Change | File |
|---|---|
| Pricing section build | `src/landing/Pricing.tsx`, `landing.css` |
| Footer disclaimer + contact | `src/landing/Footer.tsx` |
| FAQ expansion | `src/landing/Faq.tsx` |
| Billing mailtos | `src/components/settings/Billing.tsx` |
| Legal pages full text | `src/landing/LegalPages.tsx` |
| Central CTA destinations | `src/landing/destinations.ts` (new) + `LandingNav`, `Hero`, `ClosingCta`, `Pricing`, `LandingPage` |
| GET_STARTED switch day | `destinations.ts` only |

No schema, storage, auth, admin, or dashboard changes required for any of it.
