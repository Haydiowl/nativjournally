import React from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import EmptyState from '../components/ui/EmptyState'

/**
 * Archived Alerts destination (Correction Phase 1 §3).
 *
 * The Alerts feature is temporarily unavailable, so both the sidebar item and
 * the /alerts URL land here. The full Alerts page code, stored alert data, and
 * architecture are untouched and can be re-enabled later.
 */
const AlertsComingSoon: React.FC = () => {
  const navigate = useNavigate()
  return (
    <div>
      <PageHeader title="Alerts" />
      <div className="rounded-xl border border-gray-200 bg-panel">
        <EmptyState
          icon={<Bell className="h-8 w-8" />}
          title="Coming soon"
          description="Price alerts are being reworked and aren't available right now. Your saved alerts are still stored on this device."
          action={{ label: 'Back to Dashboard', onClick: () => navigate('/dashboard') }}
        />
      </div>
    </div>
  )
}

export default AlertsComingSoon
