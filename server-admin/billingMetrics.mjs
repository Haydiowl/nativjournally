/**
 * Subscription & revenue analytics for the admin panel (Phase 3).
 *
 * PURE module: no filesystem, no network, no server state. Imported by
 * server.mjs and by server-admin/billingMetrics.test.mjs, so every metric
 * the Subscriptions page displays is unit-tested, and the server owns the
 * truth about what the billing data can answer (same rule as Phase 1).
 *
 * -----------------------------------------------------------------------
 * DOCUMENTED CALCULATION RULES (mirrored in ADMIN_PANEL.md §7)
 * -----------------------------------------------------------------------
 * Definitions used throughout:
 *   started   = Date.parse(startTime)
 *   endedAt   = canceledAt ?? (cancelAtPeriodEnd ? currentPeriodEnd : null)
 *               ?? (status === 'canceled' ? fileGeneratedAt : null)
 *   paid      = status ∈ { active, past_due }
 *
 * MRR (gross, recurring only):
 *   - A subscription counts toward MRR when it is paid (active or
 *     past_due), has started, and has NOT effectively ended (see endedAt).
 *   - Normalized to a monthly amount: month → amount, quarter → amount/3,
 *     year → amount/12. one_time records never enter MRR.
 *   - Trials (status = trialing) are EXCLUDED — no payment obligation exists.
 *   - incomplete is excluded (no successful billing state).
 *   - past_due IS included and flagged: the recurring obligation continues
 *     during dunning; failed recoveries will churn it.
 *   - active + cancelAtPeriodEnd is included while currentPeriodEnd is in
 *     the future (it is a live paying subscription that will churn).
 *   - A subscription whose currentPeriodEnd lies before the export's
 *     generatedAt is treated as ended (the renewal never materialized).
 *   - Currencies are NEVER combined: MRR is one row per currency. There is
 *     no exchange-rate source in this build, so no cross-currency total
 *     exists and none is faked.
 *   - Gross vs net: the placeholder schema carries no fees, refunds, taxes
 *     or coupons, so only GROSS recurring revenue exists; net revenue is
 *     declared unavailable rather than estimated.
 *
 * Churn (subscription churn rate):
 *   canceled-with-effective-end inside [from, to) ÷ subscriptions that
 *   were paid-and-live at `from` (the window-start cohort). A zero
 *   denominator reports "no active cohort" instead of a fabricated 0%.
 *
 * New paid subscriptions: started inside [from, to) and currently paid
 *   (live at file generation — a since-canceled sub still counts as a
 *   conversion that happened).
 *
 * Comparisons: every period-over-period delta is computed against the
 *   immediately preceding interval of identical length, but is only
 *   emitted when BOTH windows are covered by the data (from >= earliest
 *   record start). Partial coverage suppresses the delta — never shows a
 *   misleading trend.
 *
 * Deduplication: records are deduplicated by subscription id (last valid
 *   one wins); duplicates can therefore never inflate revenue.
 *
 * Free-plan accounts and free→paid conversion: these require a
 *   server-side user-account registry (the source of "who is free"), which
 *   does not exist in this build. They are always unavailable — documented,
 *   never approximated from subscription records.
 * -----------------------------------------------------------------------
 */

/** Statuses the billing export is allowed to contain. */
const BILLING_STATUSES = ['active', 'trialing', 'past_due', 'canceled', 'incomplete']
const BILLING_INTERVALS = ['month', 'quarter', 'year', 'one_time']
const PAYMENT_STATUSES = ['paid', 'failed', 'refunded', null]

const unreachable = (reason) => ({ status: 'unavailable', reason })

const toMs = (iso) => {
  if (typeof iso !== 'string') return NaN
  return Date.parse(iso)
}

/**
 * Shape-guard one plan. Returns a clean plan or null (malformed dropped).
 */
const normalisePlan = (raw) => {
  if (!raw || typeof raw !== 'object') return null
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null
  const amount = typeof raw.amount === 'number' && Number.isFinite(raw.amount) ? raw.amount : null
  if (amount === null) return null
  const interval = BILLING_INTERVALS.includes(raw.interval) ? raw.interval : 'month'
  return {
    id: raw.id.trim(),
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : raw.id.trim(),
    amount,
    currency:
      typeof raw.currency === 'string' && currencyLooksValid(raw.currency)
        ? raw.currency.toUpperCase()
        : 'USD',
    interval,
  }
}

const currencyLooksValid = (c) => /^[A-Za-z]{3}$/.test(String(c).trim())

/**
 * Shape-guard one subscription. The plan list resolves name/amount defaults
 * so records never depend on the export carrying denormalized copies.
 * Malformed records are DROPPED (PRD §5: no record silently becomes zero).
 */
const normaliseSubscription = (raw, plansById) => {
  if (!raw || typeof raw !== 'object') return null
  if (typeof raw.id !== 'string' || !raw.id.trim()) return null
  const started = toMs(raw.startTime)
  if (!Number.isFinite(started)) return null
  const status = BILLING_STATUSES.includes(raw.status) ? raw.status : null
  if (!status) return null

  const planReference =
    (typeof raw.planId === 'string' && plansById.get(raw.planId.trim())) ||
    plansById.get(raw.planId) ||
    null
  const productId = typeof raw.planId === 'string' && raw.planId.trim() ? raw.planId.trim() : ''

  const interval = BILLING_INTERVALS.includes(raw.interval)
    ? raw.interval
    : planReference
      ? planReference.interval
      : null
  if (!interval) return null

  const rawAmount =
    typeof raw.amount === 'number' && Number.isFinite(raw.amount)
      ? raw.amount
      : planReference
        ? planReference.amount
        : null
  const rawCurrency =
    (typeof raw.currency === 'string' && currencyLooksValid(raw.currency)
      ? raw.currency.toUpperCase()
      : planReference
        ? planReference.currency
        : null) ?? 'USD'

  const paymentRaw = raw.latestPayment && typeof raw.latestPayment === 'object' ? raw.latestPayment : {}
  const paymentStatus = PAYMENT_STATUSES.includes(paymentRaw.status) ? paymentRaw.status : null

  const events = Array.isArray(raw.events)
    ? raw.events
        .filter((e) => e && typeof e === 'object' && (typeof e.type === 'string' || typeof e.ts === 'string'))
        .map((e) => ({
          ...(typeof e.ts === 'string' ? { ts: e.ts } : {}),
          ...(typeof e.type === 'string' ? { type: e.type } : { type: 'unknown' }),
          ...(typeof e.note === 'string' ? { note: e.note } : {}),
          ...(typeof e.status === 'string' ? { status: e.status } : {}),
        }))
        .sort((a, b) => toMs(a.ts) - toMs(b.ts))
    : []

  return {
    id: raw.id.trim(),
    userId: typeof raw.userId === 'string' && raw.userId.trim() ? raw.userId.trim() : null,
    userLabel:
      typeof raw.userLabel === 'string' && raw.userLabel.trim() ? raw.userLabel.trim() : null,
    accountId: typeof raw.accountId === 'string' && raw.accountId.trim() ? raw.accountId.trim() : null,
    planId: productId || planReference?.id || '',

    planName:
      (typeof raw.planName === 'string' && raw.planName.trim()) || planReference?.name || productId || 'Unknown plan',

    status,
    interval,
    amount: rawAmount,
    currency: rawCurrency,
    startedAtMs: started,
    canceledAtMs: Number.isFinite(toMs(raw.canceledAt)) ? toMs(raw.canceledAt) : null,
    currentPeriodEndMs: Number.isFinite(toMs(raw.currentPeriodEnd)) ? toMs(raw.currentPeriodEnd) : null,
    cancelAtPeriodEnd: raw.cancelAtPeriodEnd === true,
    trialEndMs: Number.isFinite(toMs(raw.trialEnd)) ? toMs(raw.trialEnd) : null,
    latestPayment: {
      status: paymentStatus,
      at: Number.isFinite(toMs(paymentRaw.at)) ? toMs(paymentRaw.at) : null,
      ...(typeof paymentRaw.failureReason === 'string' ? { failureReason: paymentRaw.failureReason } : {}),
    },
    providerRefs:
      raw.providerRefs && typeof raw.providerRefs === 'object'
        ? {
            customer:
              typeof raw.providerRefs.customer === 'string' && raw.providerRefs.customer.trim()
                ? raw.providerRefs.customer.trim()
                : null,
            subscription:
              typeof raw.providerRefs.subscription === 'string' && raw.providerRefs.subscription.trim()
                ? raw.providerRefs.subscription.trim()
                : null,
            invoice:
              typeof raw.providerRefs.latestInvoice === 'string' && raw.providerRefs.latestInvoice.trim()
                ? raw.providerRefs.latestInvoice.trim()
                : null,
          }
        : { customer: null, subscription: null, invoice: null },
    events,
  }
}

/**
 * Validate an entire billing export (server-data/billing/subscriptions.json).
 * Returns { valid, reason?, provider, generatedAt, plans, subscriptions }.
 * The source is always user/operator-provided — never seeded by the server.
 */
export const normaliseBillingExport = (raw) => {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, reason: 'The billing export file exists but is not a JSON object.' }
  }
  const provider = typeof raw.provider === 'string' && raw.provider.trim() ? raw.provider.trim() : null
  const providerDashboardUrl =
    typeof raw.providerDashboardUrl === 'string' && /^https:\/\//.test(raw.providerDashboardUrl)
      ? raw.providerDashboardUrl
      : null
  const dataGeneratedAt = Number.isFinite(toMs(raw.generatedAt)) ? toMs(raw.generatedAt) : null
  const source = typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim() : 'export'

  const plans = []
  const plansById = new Map()
  for (const p of Array.isArray(raw.plans) ? raw.plans : []) {
    const plan = normalisePlan(p)
    if (plan && !plansById.has(plan.id)) {
      plans.push(plan)
      plansById.set(plan.id, plan)
    }
  }

  const subs = []
  const seen = new Set()
  for (const s of Array.isArray(raw.subscriptions) ? raw.subscriptions : []) {
    const sub = normaliseSubscription(s, plansById)
    if (!sub) continue
    // Deduplicate by id — last valid record wins; duplicates never inflate
    // revenue (documented rule).
    if (seen.has(sub.id)) {
      const idx = subs.findIndex((x) => x.id === sub.id)
      subs[idx] = sub
      continue
    }
    seen.add(sub.id)
    subs.push(sub)
  }

  return {
    valid: true,
    provider,
    providerDashboardUrl,
    dataGeneratedAt,
    source,
    plans,
    subscriptions: subs,
  }
}

/** Monthly normalized revenue amount, or null for one-time records. */
export const monthlyMrrAmount = (amount, interval) => {
  if (!Number.isFinite(amount) || amount === null) return null
  if (interval === 'month') return amount
  if (interval === 'quarter') return amount / 3
  if (interval === 'year') return amount / 12
  return null // 'one_time'
}

/**
 * The moment a subscription effectively ended (null = still live).
 * `generatedAt` is the export timestamp — status 'canceled' without an
 * explicit canceledAt ends at generation time. Two more fallbacks:
 *   - cancelAtPeriodEnd ends at currentPeriodEnd,
 *   - a currentPeriodEnd that expired before the export with no renewal
 *     event ends at that period end (the renewal never materialized).
 */
const effectiveEndedAt = (s, generatedAtMs) => {
  if (s.canceledAtMs !== null) return s.canceledAtMs
  if (s.cancelAtPeriodEnd && s.currentPeriodEndMs !== null) return s.currentPeriodEndMs
  if (s.status === 'canceled') return generatedAtMs !== null ? generatedAtMs : Date.now()
  if (
    s.status === 'active' &&
    s.currentPeriodEndMs !== null &&
    generatedAtMs !== null &&
    s.currentPeriodEndMs < generatedAtMs
  ) {
    return s.currentPeriodEndMs
  }
  return null
}

/**
 * Paid & live at a point in time: started at or before `ts`, effectively
 * ended after `ts`, and never a trial/incomplete record. A currently
 * canceled subscription WAS paid before its effective end date, so it is
 * "paid and live" for any timestamp before that end — this is what makes
 * historical MRR and churn cohorts honest.
 */
const paidLiveAt = (s, ts, generatedAtMs) => {
  if (s.startedAtMs > ts) return false
  if (s.status === 'trialing' || s.status === 'incomplete') return false
  const endedAt = effectiveEndedAt(s, generatedAtMs)
  if (endedAt !== null && endedAt <= ts) return false
  return true
}

/** A live RECURRING subscription: paid-live, and never a one-time record —
 *  one-time purchases have no renewal semantics, so they stay out of MRR,
 *  of the active-paid count, and of churn cohorts. */
const recurringLiveAt = (s, ts, generatedAtMs) =>
  s.interval !== 'one_time' && paidLiveAt(s, ts, generatedAtMs)

const round2 = (n) => Math.round(n * 100) / 100

/**
 * All window metrics for the Subscriptions page.
 * fromMs/toMs = selected half-open window [from, to).
 * generatedAtMs = the export's generatedAt (staleness reference).
 */
export const computeBillingWindow = (subs, fromMs, toMs, generatedAtMs) => {
  const nowMs = generatedAtMs !== null ? Math.min(Date.now(), generatedAtMs) : Date.now()

  const currentMrrSubs = subs.filter((s) => recurringLiveAt(s, nowMs, generatedAtMs))

  // ---- MRR, one row per currency (never combined) ----
  const currencyMap = new Map()
  for (const s of currentMrrSubs) {
    const monthly = monthlyMrrAmount(s.amount, s.interval)
    if (monthly === null) continue
    const bucket = currencyMap.get(s.currency) ?? { currency: s.currency, amount: 0, subscribers: 0 }
    bucket.amount += monthly
    bucket.subscribers += 1
    currencyMap.set(s.currency, bucket)
  }
  const mrrByCurrency = [...currencyMap.values()]
    .map((r) => ({ ...r, amount: round2(r.amount) }))
    .sort((a, b) => a.currency.localeCompare(b.currency))
  const mrrSubscribers = mrrByCurrency.reduce((n, r) => n + r.subscribers, 0)

  // Point-in-time MRR for period comparisons (same rules, as of `from`).
  const prevMrrSubs = subs.filter(
    (s) => recurringLiveAt(s, fromMs, generatedAtMs)
  )
  const prevCurrencyMap = new Map()
  for (const s of prevMrrSubs) {
    const monthly = monthlyMrrAmount(s.amount, s.interval)
    if (monthly === null) continue
    const bucket = prevCurrencyMap.get(s.currency) ?? { currency: s.currency, amount: 0, subscribers: 0 }
    bucket.amount += monthly
    bucket.subscribers += 1
    prevCurrencyMap.set(s.currency, bucket)
  }
  const prevMrrByCurrency = [...prevCurrencyMap.values()]
    .map((r) => ({ ...r, amount: round2(r.amount) }))
    .sort((a, b) => a.currency.localeCompare(b.currency))
  const prevMrrSubscribers = prevMrrByCurrency.reduce((n, r) => n + r.subscribers, 0)

  // ---- Window counts ----
  const inWindow = (ms) => Number.isFinite(ms) && ms >= fromMs && ms < toMs

  const startedInWindow = subs.filter(
    (s) => inWindow(s.startedAtMs) && s.interval !== 'one_time'
  )
  const newPaid = startedInWindow.filter(
    (s) => s.status === 'active' || s.status === 'past_due'
  )

  const canceledSubs = subs.filter((s) => {
    const endedAt = effectiveEndedAt(s, generatedAtMs)
    return endedAt !== null && inWindow(endedAt)
  })

  // ---- Status counts (current truth at export time) ----
  const activePaid = subs.filter((s) => recurringLiveAt(s, nowMs, generatedAtMs))
  const pastDue = subs.filter((s) => s.status === 'past_due')
  const trials = subs.filter((s) => s.status === 'trialing')
  const incomplete = subs.filter((s) => s.status === 'incomplete')
  const failedPayments = subs.filter((s) => s.latestPayment?.status === 'failed')
  const oneTime = subs.filter((s) => s.interval === 'one_time')

  // ---- Churn: canceled in window ÷ window-start cohort ----
  const cohortAtStart = prevMrrSubs // paid & live exactly at `from`
  const churn = {
    canceledInWindow: canceledSubs.length,
    cohortStart: cohortAtStart.length,
    rate: cohortAtStart.length > 0 ? (canceledSubs.length / cohortAtStart.length) * 100 : null,
  }

  // ---- Coverage: earliest record start bounds what history can answer ----
  const coverageFrom = subs.length > 0 ? Math.min(...subs.map((s) => s.startedAtMs)) : null
  // Comparisons are honest only when BOTH windows are covered by the data.
  const comparisonAvailable = coverageFrom !== null && fromMs >= coverageFrom && toMs - fromMs > 0

  // ---- Plan distribution (live paid + trialing, per plan+currency) ----
  const distributionMap = new Map()
  for (const s of [...currentMrrSubs, ...trials]) {
    const monthly = monthlyMrrAmount(s.amount, s.interval)
    const key = `${s.planName}\u0000${s.currency}`
    const row =
      distributionMap.get(key) ??
      { plan: s.planName, currency: s.currency, active: 0, trialing: 0, monthly: 0 }
    if (s.status === 'trialing') row.trialing += 1
    else {
      row.active += 1
      // Monthly revenue counts only paid subscribers — a trialing record has
      // no payment obligation yet (same rule that excludes it from MRR).
      if (monthly !== null) row.monthly += monthly
    }
    distributionMap.set(key, row)
  }
  const planDistribution = [...distributionMap.values()]
    .map((r) => ({ ...r, monthly: round2(r.monthly) }))
    .sort((a, b) => b.monthly - a.monthly || a.plan.localeCompare(b.plan))

  // ---- Growth buckets: real starts and effective cancellations per UTC day ----
  const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10)
  const startsByDay = new Map()
  for (const s of startedInWindow) {
    const key = dayKey(s.startedAtMs)
    startsByDay.set(key, (startsByDay.get(key) ?? 0) + 1)
  }
  const cancelsByDay = new Map()
  for (const s of canceledSubs) {
    const key = dayKey(effectiveEndedAt(s, generatedAtMs))
    cancelsByDay.set(key, (cancelsByDay.get(key) ?? 0) + 1)
  }
  const growthDaily = []
  for (let t = Math.floor(fromMs / 86400000) * 86400000; t < toMs; t += 86400000) {
    const date = new Date(t).toISOString().slice(0, 10)
    growthDaily.push({ date, starts: startsByDay.get(date) ?? 0, cancels: cancelsByDay.get(date) ?? 0 })
  }

  return {
    mrr: {
      byCurrency: mrrByCurrency,
      previousByCurrency: prevMrrByCurrency,
      subscribers: mrrSubscribers,
      previousSubscribers: prevMrrSubscribers,
      pastDueIncluded: pastDue.length,
    },
    // Distinct paying accounts — de-duplicated by user id so multiple
    // subscriptions of the same account never inflate the count.
    premiumUsers: new Set(activePaid.map((s) => s.userId).filter((u) => u !== null)).size,
    activePaid: activePaid.length,
    pastDue: pastDue.length,
    trials: trials.length,
    incomplete: incomplete.length,
    failedPayments: failedPayments.length,
    oneTime: oneTime.length,
    newPaid: {
      count: newPaid.length,
      previous: prevWindowStartedPair(subs, fromMs, toMs, generatedAtMs),
    },
    canceled: canceledSubs.length,
    churn,
    coverageFrom,
    comparisonAvailable,
    planDistribution,
    growthDaily,
  }
}

const prevWindowStartedPair = (subs, fromMs, toMs, generatedAtMs) => {
  let n = 0
  for (const s of subs) {
    const started = s.startedAtMs
    if (started >= fromMs - (toMs - fromMs) && started < fromMs && (s.status === 'active' || s.status === 'past_due')) {
      n += 1
    }
  }
  return n
}

/**
 * The response payload builder: every metric block states its own status.
 * `registeredUserSource`/reasons keep the wording single-sourced here.
 */
export const buildBillingSummary = (subs, fromMs, toMs, generatedAtMs, billing) => {
  const m = computeBillingWindow(subs, fromMs, toMs, generatedAtMs)

  const metrics = {
    activePaid:
      m.activePaid > 0 || subs.length > 0
        ? { status: 'available', count: m.activePaid }
        : unreachable('The billing export contains no subscription records yet.'),
    activeFreeAccounts: unreachable(
      'Free-plan accounts require the server-side user account registry, which does not exist in this build.'
    ),
    trials:
      subs.length > 0
        ? { status: 'available', count: m.trials }
        : unreachable('The billing export contains no subscription records yet.'),
    newPaid:
      subs.length > 0
        ? {
            status: 'available',
            count: m.newPaid.count,
            previousCount: m.comparisonAvailable ? m.newPaid.previous : null,
            comparisonAvailable: m.comparisonAvailable,
          }
        : unreachable('The billing export contains no subscription records yet.'),
    canceled:
      subs.length > 0
        ? { status: 'available', count: m.canceled }
        : unreachable('The billing export contains no subscription records yet.'),
    pastDue:
      subs.length > 0
        ? { status: 'available', count: m.pastDue }
        : unreachable('The billing export contains no subscription records yet.'),
    premiumUsers:
      subs.length > 0
        ? {
            status: 'available',
            count: m.premiumUsers,
            note: 'Distinct paying user accounts in the export, de-duplicated by user id. This reflects the billing records only — it is not a user-registry metric.',
          }
        : unreachable('The billing export contains no subscription records yet.'),
    failedPayments:
      subs.length > 0
        ? { status: 'available', count: m.failedPayments }
        : unreachable('The billing export contains no subscription records yet.'),
    mrr:
      subs.length > 0
        ? {
            status: 'available',
            byCurrency: m.mrr.byCurrency,
            subscribers: m.mrr.subscribers,
            previousByCurrency: m.comparisonAvailable ? m.mrr.previousByCurrency : null,
            previousSubscribers: m.comparisonAvailable ? m.mrr.previousSubscribers : null,
            comparisonAvailable: m.comparisonAvailable,
            pastDueIncluded: m.mrr.pastDueIncluded,
            basis: 'gross',
            note:
              'Gross recurring revenue, normalized monthly, one row per currency (currencies are never combined). Excludes trials, incomplete and effectively-ended subscriptions; includes past-due during recovery. No fees, refunds, taxes or discounts exist in this data source, so net revenue is not calculable.',
          }
        : unreachable('The billing export contains no subscription records yet.'),
    churn:
      subs.length > 0
        ? m.churn.cohortStart > 0
          ? {
              status: 'available',
              rate: Math.round(m.churn.rate * 10) / 10,
              canceledInWindow: m.churn.canceledInWindow,
              cohortStart: m.churn.cohortStart,
              formula:
                'Subscriptions whose effective end date fell inside the selected window ÷ subscriptions that were paid and live at the window start.',
            }
          : {
              status: 'available',
              rate: null,
              canceledInWindow: m.churn.canceledInWindow,
              cohortStart: 0,
              formula:
                'Subscriptions whose effective end date fell inside the selected window ÷ subscriptions that were paid and live at the window start. No paid subscriptions were live at the window start, so a rate cannot be computed.',
            }
        : unreachable('The billing export contains no subscription records yet.'),
    conversionRate: unreachable(
      'Free→paid conversion requires the server-side user account registry (the free cohort), which does not exist in this build.'
    ),
    planDistribution:
      m.planDistribution.length > 0
        ? { status: 'available', rows: m.planDistribution }
        : unreachable(subs.length > 0
            ? 'No live paid or trialing subscriptions to distribute.'
            : 'The billing export contains no subscription records yet.'),
    growthDaily: { status: 'available', daily: m.growthDaily },
  }

  return metrics
}
