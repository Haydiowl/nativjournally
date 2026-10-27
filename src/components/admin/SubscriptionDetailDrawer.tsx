import React, { useState } from 'react'
import { ExternalLink, AlertTriangle, ReceiptText } from 'lucide-react'
import Drawer from '../ui/Drawer'
import Badge from '../ui/Badge'
import Button from '../ui/Button'
import EmptyState from '../ui/EmptyState'
import { formatRelativeTime } from '../../utils/formatTime'
import { adminProviderLink, AdminApiError } from '../../lib/admin/api'
import {
  subscriptionStatusLabel,
  intervalLabel,
  type AdminBillingSub,
} from '../../lib/admin/types'
import { useToast } from '../ui/Toast'

const statusVariant = (s: AdminBillingSub['status']): 'success' | 'info' | 'warning' | 'danger' | 'default' =>
  s === 'active' ? 'success'
    : s === 'trialing' ? 'info'
    : s === 'past_due' ? 'warning'
    : s === 'canceled' ? 'danger'
    : 'default'

export const SubStatusBadge: React.FC<{ sub: AdminBillingSub }> = ({ sub }) => (
  <Badge variant={statusVariant(sub.status)} size="sm" dot>
    {subscriptionStatusLabel(sub.status)}
    {sub.cancelAtPeriodEnd && sub.status === 'active' ? ' · ends at period end' : ''}
  </Badge>
)

const paymentBadge = (s: AdminBillingSub['latestPayment']['status']) =>
  s === 'paid' ? <Badge variant="success" size="sm" dot>Latest payment paid</Badge>
    : s === 'failed' ? <Badge variant="danger" size="sm" dot>Latest payment failed</Badge>
    : s === 'refunded' ? <Badge variant="warning" size="sm" dot>Latest payment refunded</Badge>
    : <Badge variant="default" size="sm">No payment recorded</Badge>

const Row: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-start justify-between gap-3 py-2">
    <span className="shrink-0 text-xs text-gray-500">{label}</span>
    <span className="min-w-0 text-right text-[13px] text-gray-900">{children}</span>
  </div>
)

const formatDay = (iso: string | null): string => {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }) + ' UTC'
}

/**
 * Subscription detail drawer (Phase 3 §4). Read-only: status, plan, period,
 * renewal/cancellation details, billing events, payment failures and the
 * related account. The billing source contains NO payment credentials —
 * there is nothing to leak, and the model below cannot carry them.
 */
const SubscriptionDetailDrawer: React.FC<{
  sub: AdminBillingSub | null
  onClose: () => void
  providerName: string | null
}> = ({ sub, onClose, providerName }) => {
  const toast = useToast()
  const [opening, setOpening] = useState<string | null>(null)

  if (!sub) return null

  const openProviderLink = async (refKind: 'customer' | 'subscription' | 'invoice') => {
    setOpening(refKind)
    try {
      const { url } = await adminProviderLink(sub.id, refKind)
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch (e) {
      toast.addToast({
        title: 'Provider link unavailable',
        description: e instanceof AdminApiError ? e.message : 'The server could not create a provider link.',
        variant: 'error',
      })
    } finally {
      setOpening(null)
    }
  }
  const hasRefs = sub.providerRefs.customer || sub.providerRefs.subscription || sub.providerRefs.invoice

  return (
    <Drawer isOpen={!!sub} onClose={onClose} size="lg" title={sub.planName} description={`Subscription ${sub.id}`}>
      <div className="flex flex-col gap-px">
        {/* ---- Current state ---- */}
        <div className="flex flex-wrap items-center gap-2 py-2">
          <SubStatusBadge sub={sub} />
          {paymentBadge(sub.latestPayment.status)}
          {sub.interval !== 'one_time' && sub.monthlyMrr != null && (
            <Badge variant="outline" size="sm">
              {sub.currency} {sub.monthlyMrr.toFixed(2)} / mo · {intervalLabel(sub.interval)} {sub.amount != null ? `${sub.currency} ${sub.amount}` : ''}
            </Badge>
          )}
          {sub.interval === 'one_time' && <Badge variant="outline" size="sm">One-time (never part of MRR)</Badge>}
        </div>

        <div className="mt-2 mb-3 h-px w-full bg-line/70" aria-hidden="true" />

        {/* ---- Account ---- */}
        <h4 className="text-[13px] font-semibold text-gray-900">Related account</h4>
        <div className="divide-y divide-gray-100">
          <Row label="User">{sub.userLabel ?? '—'}</Row>
          <Row label="User ID"><span className="font-mono text-xs">{sub.userId ?? '—'}</span></Row>
          <Row label="Account ID"><span className="font-mono text-xs">{sub.accountId ?? '—'}</span></Row>
        </div>

        {/* ---- Billing facts ---- */}
        <h4 className="mt-3 text-[13px] font-semibold text-gray-900">Plan & billing</h4>
        <div className="divide-y divide-gray-100">
          <Row label="Plan">{sub.planName}</Row>
          <Row label="Billing interval">{intervalLabel(sub.interval)}</Row>
          <Row label="Subscription start">{formatDay(sub.startTime)}</Row>
          <Row label="Current period end">{formatDay(sub.currentPeriodEnd)}</Row>
          {sub.trialEnd && <Row label="Trial end">{formatDay(sub.trialEnd)}</Row>}
          {sub.latestPayment.status === 'failed' && (
            <Row label="Latest payment failed">
              {sub.latestPayment.at ? formatRelativeTime(sub.latestPayment.at) : 'recently'}
              {sub.latestPayment.failureReason ? ` — ${sub.latestPayment.failureReason}` : ''}
            </Row>
          )}
        </div>

        {/* ---- Renewal / cancellation ---- */}
        <h4 className="mt-3 text-[13px] font-semibold text-gray-900">Renewal & cancellation</h4>
        <div className="divide-y divide-gray-100">
          <Row label="Renewal status">
            {sub.status === 'canceled' || sub.canceledAt
              ? `Canceled${sub.canceledAt ? ` ${formatDay(sub.canceledAt)}` : ''}`
              : sub.cancelAtPeriodEnd
                ? 'Cancellation requested — ends at current period end'
                : 'Renews automatically'}
          </Row>
          <Row label="Effective end date">
            {formatDay(sub.canceledAt ?? (sub.cancelAtPeriodEnd ? sub.currentPeriodEnd : null))}
          </Row>
        </div>

        {/* ---- Provider references & actions ---- */}
        <h4 className="mt-3 text-[13px] font-semibold text-gray-900">
          {providerName ? `Provider references (${providerName})` : 'Provider references'}
        </h4>
        {hasRefs && providerName ? (
          <div className="flex flex-wrap gap-2 pt-2">
            {([
              ['customer', sub.providerRefs.customer, 'Open customer'],
              ['subscription', sub.providerRefs.subscription, 'Open subscription'],
              ['invoice', sub.providerRefs.invoice, 'Open latest invoice'],
            ] as const).map(([kind, ref, label]) =>
              ref ? (
                <Button
                  key={kind}
                  variant="default"
                  size="sm"
                  leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                  onClick={() => openProviderLink(kind)}
                  isLoading={opening === kind}
                >
                  {label}
                </Button>
              ) : null
            )}
            <p className="mt-1 text-[11px] text-gray-500">
              Links resolve on the server (audited); they open the provider dashboard in a new tab.
            </p>
          </div>
        ) : (
          <div className="flex items-start gap-2 pt-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-yellow-500" aria-hidden="true" />
            <p className="text-xs text-gray-500">
              {providerName
                ? 'This subscription carries no provider references in the export.'
                : 'No billing provider dashboard is configured in the export, so provider links cannot be built.'}
            </p>
          </div>
        )}

        {/* ---- Billing events ---- */}
        <h4 className="mt-3 text-[13px] font-semibold text-gray-900">Billing events</h4>
        {sub.events.length > 0 ? (
          <ul className="flex flex-col divide-y divide-gray-100" aria-label="Billing events">
            {sub.events.slice().reverse().map((e, i) => (
              <li key={`${e.ts}-${e.type}-${i}`} className="flex items-center justify-between gap-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Badge variant="outline" size="xs"><ReceiptText className="mr-0.5 inline h-3 w-3" />{e.type}</Badge>
                  {e.note && <span className="truncate text-xs text-gray-500">{e.note}</span>}
                </div>
                {e.ts && (
                  <span className="shrink-0 text-xs text-gray-500 tabular-nums" title={e.ts}>
                    {formatRelativeTime(e.ts)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <div className="pt-2">
            <EmptyState
              title="No billing events recorded"
              description="The export carries no event history for this subscription."
              className="py-4"
            />
          </div>
        )}

        <p className="mt-4 text-[11px] leading-relaxed text-gray-500">
          This data source contains no payment credentials or card data — only subscription, plan
          and reference records, so there is nothing sensitive to expose.
        </p>
      </div>
    </Drawer>
  )
}

export default SubscriptionDetailDrawer
