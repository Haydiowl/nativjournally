import React, { useState, useEffect } from 'react'
import PageHeader from '../components/PageHeader'
import { SkeletonCard } from '../components/ui/Skeleton'
import PersonalDetails from '../components/settings/PersonalDetails'
import Preferences from '../components/settings/Preferences'
import SecurityTab from '../components/settings/SecurityTab'
import Billing from '../components/settings/Billing'

type SettingsTab = 'personal' | 'preferences' | 'security' | 'billing'

const tabs: { id: SettingsTab; label: string }[] = [
  { id: 'personal', label: 'Personal Details' },
  { id: 'preferences', label: 'Preferences' },
  { id: 'security', label: 'Security' },
  { id: 'billing', label: 'Billing' },
]

const Settings: React.FC = () => {
  const [tab, setTab] = useState<SettingsTab>('personal')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 350)
    return () => clearTimeout(timer)
  }, [])

  return (
    <div>
      <PageHeader title="Account Settings" />

      <div className="mb-6 flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-lg bg-elevated p-1" role="tablist" aria-label="Settings sections">
        {tabs.map(t => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={[
              'whitespace-nowrap rounded-md px-4 py-1.5 text-sm font-medium transition-colors',
              tab === t.id ? 'bg-primary-600/40 text-primary-400' : 'text-gray-600 hover:text-gray-900',
            ].join(' ')}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid max-w-2xl grid-cols-1 gap-4" role="status" aria-label="Loading settings">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : (
        <div role="tabpanel" aria-label={tabs.find(t => t.id === tab)?.label}>
          {tab === 'personal' && <PersonalDetails />}
          {tab === 'preferences' && <Preferences />}
          {tab === 'security' && <SecurityTab />}
          {tab === 'billing' && <Billing />}
        </div>
      )}
    </div>
  )
}

export default Settings

