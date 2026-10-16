import React, { useState } from 'react'
import { Crown, Check, Headset, X } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import Button from '../ui/Button'
import Modal from '../ui/Modal'

const PREMIUM_FEATURES = [
  'Unlimited portfolios',
  'Advanced analytics & drawdown',
  'Price alerts with everytime frequency',
  'CSV export of every view',
  'Priority support',
]

const BASIC_FEATURES = ['1 portfolio', 'Core journal & calendar', 'Community support']

const Billing: React.FC = () => {
  const { user } = useApp()
  const [plansOpen, setPlansOpen] = useState(false)
  const isPremium = user.role.toLowerCase() !== 'basic'

  return (
    <div className="max-w-2xl space-y-6">
      <section aria-label="Current plan" className="rounded-xl border border-gray-200 bg-panel p-6">
        <h2 className="mb-4 text-base font-semibold text-gray-900">Current Plan</h2>
        <div className="flex flex-col gap-4 rounded-lg border border-line bg-elevated p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="flex items-center gap-2 text-base font-bold text-gray-900">
              {isPremium && <Crown className="h-4 w-4 text-primary-400" />}
              {isPremium ? `${user.role} Plan` : 'No Subscription'}
            </p>
            <p className="mt-1 text-sm text-gray-500">
              {isPremium
                ? `You are subscribed to the ${user.role} plan.`
                : 'You are not currently subscribed to any plan.'}
            </p>
          </div>
          {!isPremium && (
            <Button variant="primary" size="sm" leftIcon={<Crown className="h-4 w-4" />} onClick={() => setPlansOpen(true)}>
              Get Premium
            </Button>
          )}
        </div>
        {isPremium && (
          <button
            type="button"
            onClick={() => setPlansOpen(true)}
            className="mt-3 text-sm font-medium text-primary-400 hover:underline"
          >
            Compare plans
          </button>
        )}
      </section>

      <section aria-label="Support" className="rounded-xl border border-gray-200 bg-panel p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-gray-900">Do you have any questions?</h2>
            <p className="mt-1 text-sm text-gray-500">Contact our customer service. We will be happy to assist you.</p>
          </div>
          <a
            href="mailto:support@nativjournal.com?subject=Support%20request"
            className="inline-flex h-9 shrink-0 items-center gap-2 rounded-lg border border-line bg-elevated px-3 text-sm font-medium text-gray-700 transition-colors hover:border-gray-500 hover:text-gray-900"
          >
            <Headset className="h-4 w-4" /> Contact Support
          </a>
        </div>
      </section>

      <Modal
        isOpen={plansOpen}
        onClose={() => setPlansOpen(false)}
        title="Plans"
        size="md"
        footer={
          <>
            <Button variant="default" size="sm" leftIcon={<X className="h-4 w-4" />} onClick={() => setPlansOpen(false)}>
              Close
            </Button>
            <a
              href="mailto:sales@nativjournal.com?subject=Premium%20plan%20enquiry"
              className="inline-flex h-9 items-center rounded-lg bg-primary-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-primary-700"
            >
              Contact Sales
            </a>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-line bg-elevated p-4">
            <p className="text-sm font-bold text-gray-900">Basic</p>
            <p className="mt-0.5 text-xs text-gray-500">Free forever</p>
            <ul className="mt-3 space-y-1.5">
              {BASIC_FEATURES.map(f => (
                <li key={f} className="flex items-start gap-1.5 text-xs text-gray-400">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-gray-500" /> {f}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl border border-primary-600/60 bg-primary-600/10 p-4">
            <p className="flex items-center gap-1.5 text-sm font-bold text-gray-900">
              <Crown className="h-4 w-4 text-primary-400" /> Premium
            </p>
            <p className="mt-0.5 text-xs text-gray-500">For serious traders</p>
            <ul className="mt-3 space-y-1.5">
              {PREMIUM_FEATURES.map(f => (
                <li key={f} className="flex items-start gap-1.5 text-xs text-gray-700">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-400" /> {f}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Modal>
    </div>
  )
}

export default Billing
