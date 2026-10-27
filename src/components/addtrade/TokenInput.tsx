import React, { useState, useMemo } from 'react'
import { X } from 'lucide-react'

interface TokenInputProps {
  label: string
  hint: string
  placeholder: string
  values: string[]
  onChange: (values: string[]) => void
  suggestions: string[]
  lowercase?: boolean
}

const TokenInput: React.FC<TokenInputProps> = ({
  label,
  hint,
  placeholder,
  values,
  onChange,
  suggestions,
  lowercase = false,
}) => {
  const [query, setQuery] = useState('')
  const [focused, setFocused] = useState(false)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return suggestions
      .filter(s => !values.includes(s))
      .filter(s => (q ? s.toLowerCase().includes(q) : true))
      .slice(0, 6)
  }, [query, suggestions, values])

  const add = (raw: string) => {
    const v = lowercase ? raw.trim().toLowerCase() : raw.trim()
    if (!v || values.includes(v)) return
    onChange([...values, v])
    setQuery('')
  }

  const remove = (value: string) => onChange(values.filter(v => v !== value))

  const showMenu = focused && filtered.length > 0

  return (
    <div className="relative">
      <label className="mb-1.5 block text-sm font-medium text-gray-800">
        {label} <span className="ml-1 text-xs font-normal text-gray-500">{hint}</span>
      </label>
      {values.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {values.map(value => (
            <span
              key={value}
              className="inline-flex items-center gap-1 rounded-full bg-primary-600/40 px-2.5 py-1 text-xs font-medium text-primary-400"
            >
              {value}
              <button
                type="button"
                onClick={() => remove(value)}
                aria-label={`Remove ${value}`}
                className="rounded-full p-0.5 hover:bg-black/20"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
      <input
        type="text"
        value={query}
        placeholder={placeholder}
        onChange={e => setQuery(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        onKeyDown={e => {
          if (e.key === 'Enter') {
            e.preventDefault()
            if (filtered.length > 0 && query.trim()) add(filtered[0])
            else add(query)
          }
        }}
        className="w-full rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900 placeholder-gray-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
      />
      {showMenu && (
        <div className="absolute left-0 right-0 z-20 mt-1 overflow-hidden rounded-lg border border-line bg-elevated shadow-lg">
          {filtered.map(s => (
            <button
              key={s}
              type="button"
              onMouseDown={e => {
                e.preventDefault()
                add(s)
              }}
              className="block w-full px-3 py-2 text-left text-sm text-gray-600 hover:bg-gray-100 hover:text-gray-900"
            >
              {s}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default TokenInput
