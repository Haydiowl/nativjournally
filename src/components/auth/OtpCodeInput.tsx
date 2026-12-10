import React, { useMemo, useRef } from 'react'
import { OTP_LENGTH, normalizeOtp } from '../../lib/auth/otp'

type Props = {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  autoFocus?: boolean
  error?: boolean
  idPrefix?: string
}

const fontUi = { fontFamily: '"Google Sans Flex", "Inter", "Segoe UI", Roboto, Helvetica, Arial, sans-serif' } as const

const OtpCodeInput: React.FC<Props> = ({ value, onChange, disabled, autoFocus, error, idPrefix = 'otp' }) => {
  const refs = useRef<Array<HTMLInputElement | null>>([])
  const digits = useMemo(() => {
    const n = normalizeOtp(value)
    return Array.from({ length: OTP_LENGTH }, (_, i) => n[i] || '')
  }, [value])

  const focusIndex = (i: number) => {
    const el = refs.current[i]
    if (el) el.focus()
  }

  const setFromIndex = (start: number, raw: string) => {
    const incoming = normalizeOtp(raw)
    if (!incoming) return
    const current = normalizeOtp(value).split('')
    let cursor = start
    for (const ch of incoming) {
      if (cursor >= OTP_LENGTH) break
      current[cursor] = ch
      cursor++
    }
    const next = current.join('').slice(0, OTP_LENGTH)
    onChange(next)
    focusIndex(Math.min(cursor, OTP_LENGTH - 1))
  }

  return (
    <div className="flex w-full items-center justify-between" style={{ gap: 8 }} role="group" aria-label="Verification code">
      {digits.map((digit, i) => (
        <input
          key={i}
          ref={el => { refs.current[i] = el }}
          id={`${idPrefix}-${i}`}
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          pattern="[0-9]*"
          maxLength={i === 0 ? OTP_LENGTH : 1}
          value={digit}
          disabled={disabled}
          autoFocus={autoFocus && i === 0}
          aria-label={`Digit ${i + 1} of ${OTP_LENGTH}`}
          onChange={e => {
            const raw = e.target.value
            const normalized = normalizeOtp(raw)
            if (normalized.length > 1) {
              // Paste/autofill into a single cell or whole field
              setFromIndex(i, normalized)
              return
            }
            const nextArr = digits.slice()
            nextArr[i] = normalized
            const next = nextArr.join('')
            onChange(next)
            if (normalized && i < OTP_LENGTH - 1) focusIndex(i + 1)
          }}
          onKeyDown={e => {
            if (e.key === 'Backspace') {
              if (digits[i]) {
                const nextArr = digits.slice()
                nextArr[i] = ''
                onChange(nextArr.join(''))
                e.preventDefault()
                return
              }
              if (i > 0) {
                const nextArr = digits.slice()
                nextArr[i - 1] = ''
                onChange(nextArr.join(''))
                focusIndex(i - 1)
                e.preventDefault()
              }
            } else if (e.key === 'ArrowLeft' && i > 0) {
              e.preventDefault(); focusIndex(i - 1)
            } else if (e.key === 'ArrowRight' && i < OTP_LENGTH - 1) {
              e.preventDefault(); focusIndex(i + 1)
            }
          }}
          onPaste={e => {
            const text = e.clipboardData.getData('text')
            const normalized = normalizeOtp(text)
            if (!normalized) return
            e.preventDefault()
            setFromIndex(i, normalized)
          }}
          onFocus={e => e.currentTarget.select()}
          className="figma-auth-input w-full bg-transparent text-center outline-none disabled:cursor-not-allowed disabled:opacity-50"
          style={{
            ...fontUi,
            height: 52,
            maxWidth: 52,
            borderRadius: 14,
            background: '#161616',
            border: `1px solid ${error ? 'rgba(248,113,113,0.55)' : 'rgba(98, 98, 98, 0.15)'}`,
            color: '#FFFFFF',
            fontSize: 20,
            lineHeight: '24px',
            fontWeight: 500,
          }}
        />
      ))}
    </div>
  )
}

export default OtpCodeInput
