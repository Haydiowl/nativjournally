# Monovies Admin Panel — Phase 1 (Shell & Overview)

>This document is the single source of truth for the admin panel's authorization model,
>data sources, and metric calculations introduced in Phase 1 of the admin build
>(PRD: "Phase 1 — Build the Monovise admin shell & overview dashboard").
>The underlying codebase audit facts are summarised from the Phase 0 audit.

---

## 1. Authorization model

The application has **no user authentication system**. The trading app's "sign in"
(`src/lib/session.ts`) is a localStorage demo flag (`nativjournal:session`), and
`src/store/security.ts` stores a password hash in localStorage that is never enforced
on any route. Therefore the admin panel gates on the **only trusted surface in this
codebase: `server.mjs`**.

| Layer | Mechanism |
|---|---|
| Credential | `ADMIN_PASSWORD` env var (untracked `.env`). No default: when unset, admin login always returns `500 MISSING_CONFIG` and the panel stays closed. |
| Login | `POST /api/admin/login` → server verifies the password with a **timing-safe sha256-digest compare**, then issues an **HMAC-SHA256-signed session cookie** (Payload = `issuedAt.ttl`, HttpOnly, SameSite=Strict, Path=/, Max-Age 12h, `Secure` added automatically on TLS). |
| Session secret | `ADMIN_SESSION_SECRET` env, defaulting to a key derived from `ADMIN_PASSWORD` — **rotating the password instantly invalidates every issued cookie**. |
| Enforcement | Every `/api/admin/*` **data endpoint re-verifies the cookie on every request** (`verifyAdminToken` re-checks signature with `timingSafeEqual` and TTL). The client store (`src/store/adminStore.ts`) is a **render hint only**; a mid-session 401 (expiry/revocation) flips the UI to the sign-in screen. |
| Login throttling | Failures are counted per remote address; 8 failures within the window locks out login for 15 minutes (`429 LOCKED`). Lockout state is process-local and resets on restart. |
| Plains of failure | No public admin registration flow; unknown paths inside `/admin` never render admin structure until the server session is valid. Unauthorized visitors see the sign-in screen and nothing else. |

Cookie name: `monovies_admin_session`. There is intentionally **no user-table, no
roles, no per-user permissions**: Phase 0 audit result — scopes for multi-user admin
roles need the user registry (see §4) and are deferred, not faked.

---

## 2. Routes and shell

Inside the signed-in trading app only (App.tsx unchanged for main routes):

| Route | Page | Implemented in Phase 1 |
|---|---|---|
| `/admin` | Admin Overview (this phase) | ✅ |
| `/admin/users` | Stub — "Arrives in a later phase" | — |
| `/admin/analytics` | Stub | — |
| `/admin/subscriptions` | Stub | — |
| `/admin/usage` | Stub | — |
| `/admin/support` | Stub | — |
| `/admin/notifications` | Stub | — |
| `/admin/security` | Stub (will browse the full server event log) | — |
| `/admin/settings` | Stub | — |
| `/admin/*` unknown | Stub "Not found — pick a section" | — |

The admin area reuses the design system exactly (`tokens.css` surfaces, `Sidebar`
conventions: nav categories, filled-icon active treatment, collapsed rail 68px,
expanded 240px, brand block with the Monovies mark; `PageHeader`, `SectionCard`,
`SectionHeader`, `EmptyState`, `ErrorState`, `Skeleton*`, `Badge`, `Input`, `Modal`,
`InfoHint`, dark chart constants). It shares **no state** with the trading app's
zustand store (`useTradeStore`): state lives in `src/store/adminStore.ts`.
Date preferences persist to `nativjournal:adminDatePrefs` — a **new** key; the main
app's `nativjournal:shellDatePrefs` and all `nativjournal:*` data keys are untouched.

---

## 3. Data sources and metric statuses

The build has **no backend database** — the trading app persists to the browser's
`localStorage["nativjournal:data:v1"]` (demo data, one local user) and
`IndexedDB["nativjournal-media"]`. None of that can back cross-user admin metrics.

The server therefore owns the Overview payload entirely
(`GET /api/admin/overview`, validated cookie). Every metric in the response carries
an explicit `status`:

| Metric | Status | Source / dependency |
|---|---|---|
| Registered users | `unavailable` | No server-side user account registry exists. Becomes available when account creation is stored server-side (users module phase). |
| New registrations | `unavailable` | Same dependency as above. |
| DAU / WAU / MAU | `unavailable` | Requires per-user, per-event activity records on the server. |
| Inactive users | `unavailable` | Same. |
| Premium / Free users | `unavailable` | The one local UI user's `role: "Premium"` is demo styling, not billing data. Requires plan records (billing integration). |
| MRR | `unavailable` | No billing integration exists in this build (the Settings "Billing" tab is display-only). |
| New paid subscriptions | `unavailable` | Same. |
| Cancellations / churn | `unavailable` | Same. |
| Failed payments | `unavailable` | Same. |
| **Server events** (KPIs, activity chart, recent-events list) | `available` | The server's append-only event log (below) — real events only, never seeded or backfilled. |

### The server event log

`server-data/server-events.jsonl` (gitignored), append-only JSONL, rotate-keeping
the newest 4000 lines past 2 MB. Written by `server.mjs` on events that actually
happen:

| Event | Meaning |
|---|---|
| `admin_login` (success / failure) | Successful / rejected admin credential attempts |
| `admin_logout` | Admin signed out |
| `admin_denied` | Unauthorized attempt to read admin data endpoints |
| `ai_extract` (success / error) | Chart-extraction API request handled |
| `ai_verify` (success / error) | Price-verification API request handled |
| `server_start` | Server process started |

Nothing sensitive is logged: no passwords, no image payloads, no user content —
only `{ ts, type, outcome? }`.

---

## 4. Calculation conventions (PRD §5)

* **Time zone: UTC everywhere.** Event timestamps are stored as ISO-8601 (UTC) and
  bucketed by UTC calendar day. The client resolves ranges in UTC too
  (`src/lib/admin/range.ts`) so a server in any locale produces identical windows.
* **Range semantics:** a window is the half-open interval `[from, to)`. Presets
  (7D / 30D / 90D) cover the last N days **including the running UTC day**.
* **Comparison period:** the immediately preceding interval of identical length,
  ending exactly at `from` — no overlap, no double-count. Shown as
  `+N / -N vs prev` on event KPIs.
* **Deduplication rules (for the future sources):** DAU/WAU/MAU must count unique
  users, never raw events; cohort comparisons use one consistent interval per row.
* **Custom ranges:** pick exact UTC days (inclusive of both endpoints), max 366
  days, validated identically on the client (pre-flight, `resolveAdminRange`) and
  the server (`BAD_RANGE` on violation). Range requests never reach further than
  the end of tomorrow.

Because the server derives the comparison window itself from the request's
`from`/`to`, the client cannot desynchronize the math.

---

## 5. Running and verifying

```bash
# 1. Configure the operator credential (untracked .env)
echo "ADMIN_PASSWORD=<high-entropy secret>" >> .env

# 2. Build + serve (same origin serves both the SPA and the admin API)
node node_modules/vite/bin/vite.js build
node server.mjs            # PORT defaults to 3000; set PORT to override

# 3. Open http://localhost:3000/admin — sign in with the operator password
```

Dev mode: run `node server.mjs` alongside `vite dev` — `vite.config.ts` proxies
`/api/admin` to the server port. (`vite preview` alone has no admin API.)

Honest-state notes:

* A fresh install shows the Overview populated with genuine zeros, an empty
  activity chart ("No server events yet") and empty recent-events list — the data
  starts the moment real events occur. No seed data is ever created.
* With `vite preview` (no backend) the admin shows the server-unreachable state
  after retry exhaustion — correct, because there is nothing to verify against.

---

## 6. Out of scope for Phase 1 (deliberately)

* Users / Subscriptions / Usage / Support / Notifications / Security-audit-browsing
  / Settings modules — stub pages only.
* Any change to the trading app's routes, stores, navigation, or persistence.
* Roles / multi-admin permissions (needs the user registry first).
* The `$ → ZAR` currency conversion (333 hardcoded formatters): still pending the
  user's decision; unrelated to the admin panel.

---

# Phase 4 — Growth & product analytics (`/admin/analytics`)

## 7. Event tracking layer

The client posts small, pseudonymous product events to **`POST /api/analytics/ingest`**
(fire-and-forget, wired at single choke points in `src/lib/analytics/track.ts`).
They land in **`server-data/product-events.jsonl`** (gitignored), append-only
JSONL, rotation-keeping the newest 6000 lines past 2 MB. Record schema:

```json
{ "ts": "<ISO — stamped by the SERVER, client clocks are ignored>",
  "type": "<one of the whitelist below>",
  "localId": "<8–64 chars [A-Za-z0-9_-]; anonymous per-device id>",
  "eventId": "<same charset — idempotency key; dedupe keeps the FIRST>",
  "n": 0 }
```

Event-type whitelist (client and server must stay in sync):

| Type | Meaning | Wired at |
|---|---|---|
| `app_opened` | App opened (once per browser session) | `Layout` mount |
| `trade_created` | A trade was created (manual, CSV, broker-sync, screenshot) | `useTradeStore.addTrade` |
| `trade_updated` | A deliberate single-trade edit | `TradeFormModal` save (NOT store-level — bulk auto-tagging also calls `updateTrade` and would be noise) |
| `trade_deleted` | A trade was deleted | `useTradeStore.deleteTrade` |
| `journal_entry_created` | A journal entry was written | `useTradeStore.addJournalEntry` |
| `goal_created` / `goal_updated` | Profit goal created / updated | `useTradeStore.addGoal` / `updateGoal` |

Ingest hardening: closed type whitelist, strict id patterns, one optional small
integer (`n`), tiny body, 60 events/min per IP (429 beyond), no free text,
no IP/user-agent/credentials/journal text/financial data ever stored.
PRD-listed events that are NOT instrumented (no such UI exists in this build):
registration, e-mail verification, onboarding steps, checkout, paid-subscription
completion, backtesting, session reviews. They will never be faked.

## 8. Analytics metric definitions (server-computed)

`GET /api/admin/analytics?from=&to=` (validated admin cookie) — pure math in
`server-admin/productMetrics.mjs` (tested: `productMetrics.test.mjs`, 18 specs).
The UI's "Definitions" card mirrors these texts from the server payload.

* **Unit**: one anonymous device (`localId`). No account registry exists, so
  nothing here claims to be a "user" metric; labels say *devices*.
* **Active in window**: ≥ 1 event in `[from, to)`. Daily buckets are UTC
  calendar days; weeks Mon–Sun UTC. Event counts and unique-device counts are
  separate quantities and never conflated.
* **New / returning / reactivated / inactive**: new = first-ever event in the
  window; returning = active with prior activity; reactivated = returning after
  a ≥ 14-day gap; inactive = previously active, no events in the window.
* **Activation rate**: share of new devices that record `trade_created` OR
  `journal_entry_created` within 7 days of their first event.
* **Funnel** (measurable steps only): app_opened → first trade logged → first
  journal entry written — unique devices per step at their in-window first
  qualifying event; conversions are per-device-once. Registration / e-mail /
  checkout / paid-subscription funnels are unavailable (not instrumented).
* **Cohort retention**: cohorts group devices by first-seen week (UTC); each
  cell shows the retained device count AND its percentage D days after the
  cohort week start (D = 1/7/14/28). Cells too recent to be fully observed are
  marked "observing" in the UI — a young cohort is never shown as 0%.
* **Feature adoption**: per event type — devices, events, and the previous
  equivalent window's same figures. Adopter-vs-non-adopter comparisons are
  labelled observational in the payload; small-sample comparisons are withheld
  rather than presented.
* **Import registration**: PRD §2 acquisition-source breakdowns are
  unavailable — no referring-source data was ever collected, and none is
  inferred (§8).

`GET /api/admin/analytics/export` returns an **aggregate-only** CSV (KPIs,
funnel, weekly actives, cohort cells, adoption rows). Row-level/user-level
export is deliberately not implemented: there is no role model to authorize it
(yet), and the underlying log is pseudonymous rather than user-identifying.

---

# Phase 5 — Operations, Support & Security (support, notifications, audit)

## 9. Support & Feedback (`/admin/support`)

Records live in **`server-data/support/tickets.json`** (gitignored by the
`server-data/` rule; the directory is created on demand). The server never
seeds it, and a missing or unparseable file is reported honestly
(`configured: false` / `configError`) rather than papered over with invented
tickets. Two ways a record exists:

* **Integrations / operator**: a process with filesystem access writes the
  document directly. See the store schema below; the loader validates and
  rejects (never truncates) oversize or malformed entries, dedupes by `id`
  (last write wins) and drops `null` records into `dataSource.rejected`.
* **Intake API** (rate-limited, `POST /api/support/intake`):

  ```json
  { "subject": "…<=200 chars (required)", "body": "…<=4000 chars",
    "category": "feedback|bug|support_request",   // default feedback
    "userLabel": "…<=80 chars (optional)", "accountId": "…<=80 chars (optional)" }
  ```

  Requires a non-empty subject with some content; ids are `fb_…uuid`.
  Shares the analytics rate-limit budget (`intake:` prefix) — a client that
  floods either receives 429. Rejections are audited (`intake_rejected`).

Store schema: `{ tickets: [ticket, …] }` where a ticket carries `id`,
`subject`, `category`, `priority` (`low|medium|high`), `status`
(`new|in_progress|resolved|closed`), `createdAt`, `updatedAt`, `body`,
`userLabel`, `accountId`, `assignee`, `internalNotes: [{ts, note, author}]`.
Operator mutations (`POST /api/admin/support/update`, permission
`manage.support`) re-validate everything server-side: unknown status →
`BAD_STATUS`, unknown id → 404, alias/oversize guard as above. Every accepted
change is audited (`support_updated` with the reqId and a short change note).

The UI is an honest operator surface: status KPI cards (case states), search +
category/priority/status filters, a directory, and a detail drawer for status
transition, assignment and appending an internal note. Internal notes are
operator-only and never leave the admin API.

## 10. Announcements (`/admin/notifications`) — in-app only

The store is **`server-data/announcements/store.json`**: created on first
composition, never seeded, honestly empty until a draft exists.

Lifecycle: **draft → (preview + explicit confirm) → published**. Drafts are
mutable (`update`); publishing is exactly-once — a published announcement can
never be edited, unpublished, re-sent, or published again
(`409 ALREADY_PUBLISHED` on any retry), and a deliberately withdrawn draft is
published never (`cancelled`; publishing it again → `409 CANCELLED`). Sending
requires `confirmed: true` (`400 CONFIRM_REQUIRED` otherwise) and no longer
validates size caps. Delivery state honesty:

* The **only channel** is the in-app feed `GET /api/announcements` (public,
  anonymous). There is no email, no push, no scheduling, and no audience
  targeting in this build — the payload's `notes` and the UI say so verbatim.
* A successful HTTP serve of a published item increments its
  `servedCount` / `lastServedAt`, labelled **"served"** — never "delivered"
  or "read", because the app cannot confirm individual receipt.
* The public feed returns only `{id,title,body,publishedAt}` — admin fields
  are stripped server-side.

Permissions: list `view.overview`-class gate is *not* used — compose/send
require `send.communications` (operator role). Every create/update/publish is
audited with the acting reqId.

## 11. Security & Audit Logs (`/admin/security`)

* **Auditable events** read `server-events.jsonl` (the append-only log that
  already powered Overview). Fields per event: `ts, type, outcome?, refId?,
  note?, reqId?` — *no content, no credentials, no free-text beyond the fixed
  integration notes*. `GET /api/admin/audit?from=&to=` (permission
  `review.security`) returns the events in range (ISO UTC validation,
  newest-first, capped to the last 500 shown) plus an `appendOnlyNote`. The
  UI offers the shared 7d/30d/90d/custom range bar plus search and
  type-filter; an empty window is shown as an honest result.
* **System health** (`GET /api/admin/health`, `view.overview`) is read from
  the same log: 7-day counts for `ai_extract:error`, `ai_verify:error`,
  `admin_login:failure`, `admin_denied`, `ingest_rejected`,
  `intake_rejected`; AI success count; uptime since the last `server_start`;
  billing loader state; and the announcements-feed route name. Anything this
  build genuinely cannot observe is listed in `unavailable[]` and labelled in
  the UI rather than shown as 0.

## 12. Permission matrix (Phase 5)

Single role **`operator`** (in `.env`'s `ADMIN_ROLE`, default `operator`)
holds all permissions; `supportAgent` and `auditor` roles are defined to prove
least privilege and are audited with `admin_forbidden` if they ever reach a
gate they do not own:

| Permission key | Routes |
| --- | --- |
| `view.overview` | `/api/admin/overview`, `/api/admin/health` |
| `manage.subscriptions` | `/api/admin/billing`, `/api/admin/billing/open-link` |
| `view.analytics` | `/api/admin/analytics`, `/api/admin/analytics/export` (export also audited `admin_export`) |
| `manage.support` | `/api/admin/support`, `/api/admin/support/update` |
| `send.communications` | `/api/admin/announcements*` |
| `review.security` | `/api/admin/audit` |

Intake (`POST /api/support/intake`) is public (rate-limited + audited).
Authorization happens in `adminGate` **on the server on every request**; the
client merely reflects the outcome (401 → sign-out state, 403 → audited
denial).

---

# Final QA (Phase 6 — integration & verification pass)

Verification performed 2026-10-21 — no redesign; correctness, integration,
security, data-integrity and visual-consistency checks only.

* **Design-system lock (§1).** The admin panel consumes the app's shared kit
  (`ui/Button`, `ui/Badge`, `ui/Modal`, `ui/DarkSelect`, `ui/Input`,
  `ui/Skeleton`, `ui/EmptyState`, `ui/ErrorState`, `PageHeader`,
  `SectionCard`, `KpiCard`, `AdminDateBar`) and the same dark-first token
  ramp, so page geometry (`max-w-[1680px] px-4 … lg:px-6`), radii, borders
  and typography are carried by ARE the original components. Three hardcoded
  light-theme violations found in the audit were corrected to tokens: the
  analytics export button (now the shared default `Button`), the announcement
  composer textarea (`rounded-md border-line bg-elevated` like every input),
  and the security banner (amber → the standard yellow/`role="alert"`
  treatment). No original user-facing app surface was modified.
* **Metric reconciliation (§2).** A seeded end-to-end reconciliation harness
  (`verify/admin-reconcile.mjs`, 16 checks) proved headline totals equal
  detail rows for billing (activePaid / premiumUsers / trials / MRR per
  currency, duplicate-id collapse), analytics (unique devices, deduped event
  counts, 7-day activation), support counts/per-row statuses, announcement
  state counts and served counters, health and audit shape. No mock, demo or
  fallback value exists anywhere in the admin data path; every unavailable
  quantity renders as an explicit unavailable/empty state.
* **Security (§3).** `verify/admin-security.mjs` (17 checks): all admin GETs
  and mutations 401 without/forged credentials; wrong password 401 and
  audited; HttpOnly session cookie; send-without-confirmation 400; audit
  events carry only whitelisted fields; no password/stack-trace echo in
  payloads; intake validation 400; unknown ticket 404. Role enforcement was
  additionally exercised end-to-end with a least-privilege (auditor) build:
  `manage.*`/`send.communications` routes → 403 with `admin_forbidden`
  audit events (refIds: `send.communications`, `manage.support`), while
  `view.overview` / `view.analytics` / `review.security` stayed accessible.
* **Data integrity (§4).** No migration exists or is required: every store is
  additive under gitignored `server-data/` and absent files mean
  "genuinely unconfigured". Nothing admin-side reads, writes or renames the
  user's `nativjournal:*` journal data (only `nativjournal:adminDatePrefs`
  for the admin's own range memory and `nativjournal:analyticsDevice`, an
  anonymous device id, declared from Phase 4). All browser tests ran in
  throwaway Chrome profiles; all row-level fixtures were deleted after
  verification; unit tests are pure (no fs, no user data access).
* **Functional + responsive (§5/§6).** Route-walk harness
  (`verify/admin-phase6.mjs`, 17 checks/viewport) rendered every admin route
  (implemented modules and honest later-phase stubs, plus the not-found
  page) at 1440 / 1280 / 1024 / 768 / 390: no dead links, dialogs operate,
  the custom range applies, support table lists rows, and page-level
  horizontal overflow stayed at 0px; zero `pageerror` at every width.
* **Engineering (§7).** `tsc --noEmit` clean; no ESLint config exists in this
  project (nothing to run beyond the enforced TS + tests); `npm test`
  126 src + 51 server-admin all pass; production build succeeds.
* **Fixes shipped during this pass:** oversize ticket fields are now
  rejected whole instead of being silently truncated
  (`server-admin/opsStore.mjs`, regression test added) — aligning code with
  the documented never-truncate rule; the three token violations above; the
  earlier in-pass served-counter semantics fix is documented in §10.

Known limitations (documented, not silently dropped): single operator role in
production (least-privilege matrix enforced by `requirePermission` and proven
under test); users/usage/settings sections remain honest stub pages by scope.
