import React from 'react'

export type JournalTab = 'notes' | 'strategies' | 'tags' | 'mistakes'

const tabs: { id: JournalTab; label: string }[] = [
  { id: 'notes', label: 'Entries' },
  { id: 'strategies', label: 'Strategies' },
  { id: 'tags', label: 'Tags' },
  { id: 'mistakes', label: 'Mistakes' },
]

interface JournalTabsProps {
  active: JournalTab
  onChange: (tab: JournalTab) => void
}

/**
 * Phase 3 §1/§9 — the first tab is the reflection view; the structured trade
 * history (table, search, filters, pagination) now lives on Trade Logs.
 */
const JournalTabs: React.FC<JournalTabsProps> = ({ active, onChange }) => {
  return (
    <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Journal views">
      {tabs.map(tab => {
        const isActive = active === tab.id
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={[
              'rounded-md px-4 py-2 text-sm font-medium transition-colors',
              isActive
                ? 'bg-primary-600/40 text-primary-400'
                : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900',
            ].join(' ')}
          >
            {tab.label}
          </button>
        )
      })}
    </div>
  )
}

export default JournalTabs
