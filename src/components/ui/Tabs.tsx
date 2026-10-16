import React, { useState } from 'react'

interface Tab {
  id: string
  label: string
  icon?: React.ReactNode
  disabled?: boolean
  badge?: string | number
}

interface TabsProps {
  tabs: Tab[]
  activeTab?: string
  onChange?: (tabId: string) => void
  variant?: 'underline' | 'pills' | 'boxed'
  size?: 'sm' | 'md' | 'lg'
  fullWidth?: boolean
}

const Tabs: React.FC<TabsProps> = ({
  tabs,
  activeTab,
  onChange,
  variant = 'underline',
  size = 'md',
  fullWidth = false,
}) => {
  const [internalActive, setInternalActive] = useState(tabs[0]?.id || '')
  const current = activeTab ?? internalActive

  const handleChange = (tabId: string) => {
    setInternalActive(tabId)
    onChange?.(tabId)
  }

  const sizeClasses = {
    sm: 'px-3 py-1.5 text-xs',
    md: 'px-4 py-2 text-sm',
    lg: 'px-5 py-2.5 text-base',
  }

  const variantClasses = {
    underline: 'border-b-2',
    pills: 'rounded-md',
    boxed: 'rounded-md border',
  }

  return (
    <div
      className={[
        'flex',
        variant === 'underline' ? 'border-b border-gray-200 gap-0' : 'gap-1',
        fullWidth ? 'w-full' : '',
      ].join(' ')}
      role="tablist"
    >
      {tabs.map(tab => {
        const isActive = tab.id === current
        return (
          <button
            key={tab.id}
            role="tab"
            aria-selected={isActive}
            disabled={tab.disabled}
            onClick={() => handleChange(tab.id)}
            className={[
              'inline-flex items-center gap-2 font-medium transition-all duration-200 whitespace-nowrap',
              'focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2',
              'disabled:cursor-not-allowed disabled:opacity-50',
              sizeClasses[size],
              variantClasses[variant],
              fullWidth ? 'flex-1 justify-center' : '',
              variant === 'underline'
                ? isActive
                  ? 'border-primary-600 text-primary-600'
                  : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-700'
                : variant === 'pills'
                  ? isActive
                    ? 'bg-primary-600 text-white shadow-sm'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                  : isActive
                    ? 'border-primary-200 bg-primary-50 text-primary-400'
                    : 'border-transparent text-gray-600 hover:bg-gray-50 hover:text-gray-900',
            ].join(' ')}
          >
            {tab.icon}
            {tab.label}
            {tab.badge !== undefined && (
              <span
                className={[
                  'inline-flex items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-medium',
                  isActive && variant === 'pills'
                    ? 'bg-white/20 text-white'
                    : isActive
                      ? 'bg-primary-100 text-primary-400'
                      : 'bg-gray-100 text-gray-600',
                ].join(' ')}
              >
                {tab.badge}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export default Tabs