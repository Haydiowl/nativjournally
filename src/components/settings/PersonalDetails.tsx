import React, { useState } from 'react'
import { Save, RotateCcw, Check } from 'lucide-react'
import { useApp } from '../../context/AppContext'
import { useToast } from '../ui/Toast'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Select from '../ui/Select'

const ROLES = ['Premium', 'Basic', 'Trial']

const PersonalDetails: React.FC = () => {
  const { user, setUser } = useApp()
  const toast = useToast()
  const [name, setName] = useState(user.name)
  const [email, setEmail] = useState(user.email)
  const [role, setRole] = useState(user.role)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [savedFlash, setSavedFlash] = useState(false)

  const dirty = name !== user.name || email !== user.email || role !== user.role

  const handleSave = () => {
    const errs: Record<string, string> = {}
    if (!name.trim()) errs.name = 'Name is required'
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errs.email = 'Enter a valid email address'
    setErrors(errs)
    if (Object.keys(errs).length > 0) return
    setUser({ ...user, name: name.trim(), email: email.trim(), role })
    toast.addToast({ title: 'Profile saved', description: 'Your personal details were updated', variant: 'success' })
    setSavedFlash(true)
    window.setTimeout(() => setSavedFlash(false), 2000)
  }

  const handleReset = () => {
    setName(user.name)
    setEmail(user.email)
    setRole(user.role)
    setErrors({})
  }

  return (
    <div className="max-w-2xl rounded-xl border border-gray-200 bg-panel p-6">
      <div className="mb-6 flex items-center gap-4">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary-100 text-xl font-bold text-primary-400">
          {(name.trim().charAt(0) || user.name.charAt(0)).toUpperCase()}
        </div>
        <div>
          <p className="text-base font-semibold text-gray-900">{user.name}</p>
          <p className="text-sm text-gray-500">{user.role} plan</p>
        </div>
        {savedFlash && (
          <span className="ml-auto inline-flex items-center gap-1 text-sm font-medium text-green-600">
            <Check className="h-4 w-4" /> Saved
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="Name"
          placeholder="Your name"
          value={name}
          onChange={e => {
            setName(e.target.value)
            if (errors.name) setErrors(prev => ({ ...prev, name: '' }))
          }}
          error={errors.name}
        />
        <Input
          label="Email"
          type="email"
          placeholder="you@example.com"
          value={email}
          onChange={e => {
            setEmail(e.target.value)
            if (errors.email) setErrors(prev => ({ ...prev, email: '' }))
          }}
          error={errors.email}
        />
      </div>

      <div className="mt-4">
        <label htmlFor="profile-role" className="mb-1.5 block text-sm font-medium text-gray-700">
          Plan
        </label>
        <Select
          id="profile-role"
          value={ROLES.includes(role) ? role : 'Basic'}
          onChange={e => setRole(e.target.value)}
          options={ROLES.map(r => ({ value: r, label: r }))}
        />
        <p className="mt-1.5 text-xs text-gray-500">Shown in the header next to your name.</p>
      </div>

      <div className="mt-6 flex items-center justify-end gap-3 border-t border-gray-100 pt-5">
        <Button variant="default" size="sm" leftIcon={<RotateCcw className="h-4 w-4" />} onClick={handleReset} disabled={!dirty}>
          Reset
        </Button>
        <Button variant="primary" size="sm" leftIcon={<Save className="h-4 w-4" />} onClick={handleSave} disabled={!dirty}>
          Save Changes
        </Button>
      </div>
    </div>
  )
}

export default PersonalDetails
