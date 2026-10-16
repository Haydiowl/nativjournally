import React, { useState } from 'react'
import { Save, MonitorSmartphone, Check } from 'lucide-react'
import { useToast } from '../ui/Toast'
import Button from '../ui/Button'
import Input from '../ui/Input'
import { getSecurity, hasPassword, verifyPassword, setPassword, describeSession } from '../../store/security'
import { formatRelativeTime } from '../../utils/formatTime'

const SecurityTab: React.FC = () => {
  const toast = useToast()
  const [session] = useState(() => getSecurity())
  const [device] = useState(() => describeSession())
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [savedFlash, setSavedFlash] = useState(false)
  const [passwordSet, setPasswordSet] = useState(hasPassword())
  const [lastChanged, setLastChanged] = useState<string | null>(getSecurity().passwordUpdatedAt)

  const handleSave = async () => {
    const errs: Record<string, string> = {}
    if (passwordSet && !current) errs.current = 'Enter your current password'
    if (next.length < 8) errs.next = 'Use at least 8 characters'
    if (confirm !== next) errs.confirm = 'Passwords do not match'
    if (passwordSet && current && !(await verifyPassword(current))) errs.current = 'Current password is incorrect'
    setErrors(errs)
    if (Object.keys(errs).length > 0) return
    await setPassword(next)
    setPasswordSet(true)
    setLastChanged(getSecurity().passwordUpdatedAt)
    setCurrent('')
    setNext('')
    setConfirm('')
    toast.addToast({ title: 'Password updated', description: 'Your local password was changed', variant: 'success' })
    setSavedFlash(true)
    window.setTimeout(() => setSavedFlash(false), 2000)
  }

  return (
    <div className="max-w-2xl space-y-6">
      <section aria-label="Active sessions" className="rounded-xl border border-gray-200 bg-panel p-6">
        <h2 className="mb-4 text-base font-semibold text-gray-900">Active Sessions</h2>
        <div className="flex items-center gap-3 rounded-lg border border-line bg-elevated px-4 py-3">
          <MonitorSmartphone className="h-5 w-5 shrink-0 text-primary-400" />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-gray-900">
              {device.browser} on {device.os}
            </p>
            <p className="text-xs text-gray-500">
              Started {formatRelativeTime(session.sessionStartedAt)}
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-green-500/15 px-2 py-0.5 text-xs font-medium text-green-600">
            <span className="h-1.5 w-1.5 rounded-full bg-green-500" /> Current
          </span>
        </div>
      </section>

      <section aria-label="Change password" className="rounded-xl border border-gray-200 bg-panel p-6">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-gray-900">Password</h2>
            <p className="mt-0.5 text-xs text-gray-500">
              {lastChanged ? `Last changed ${formatRelativeTime(lastChanged)}` : 'No local password set yet'}
            </p>
          </div>
          {savedFlash && (
            <span className="inline-flex items-center gap-1 text-sm font-medium text-green-600">
              <Check className="h-4 w-4" /> Saved
            </span>
          )}
        </div>
        <div className="space-y-4">
          {passwordSet && (
            <Input
              label="Current password"
              type="password"
              placeholder="••••••••"
              autoComplete="current-password"
              value={current}
              onChange={e => {
                setCurrent(e.target.value)
                if (errors.current) setErrors(prev => ({ ...prev, current: '' }))
              }}
              error={errors.current}
            />
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              label="New password"
              type="password"
              placeholder="Min. 8 characters"
              autoComplete="new-password"
              value={next}
              onChange={e => {
                setNext(e.target.value)
                if (errors.next) setErrors(prev => ({ ...prev, next: '' }))
              }}
              error={errors.next}
            />
            <Input
              label="Confirm new password"
              type="password"
              placeholder="Repeat password"
              autoComplete="new-password"
              value={confirm}
              onChange={e => {
                setConfirm(e.target.value)
                if (errors.confirm) setErrors(prev => ({ ...prev, confirm: '' }))
              }}
              error={errors.confirm}
            />
          </div>
          <div className="flex justify-end">
            <Button variant="primary" size="sm" leftIcon={<Save className="h-4 w-4" />} onClick={handleSave}>
              {passwordSet ? 'Change Password' : 'Set Password'}
            </Button>
          </div>
        </div>
      </section>
    </div>
  )
}

export default SecurityTab
