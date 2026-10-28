import React from 'react'
import { useNavigate } from 'react-router-dom'
import { MapPinOff } from 'lucide-react'
import EmptyState from '../components/ui/EmptyState'

const NotFound: React.FC = () => {
  const navigate = useNavigate()
  return (
    <div className="rounded-xl border border-gray-200 bg-panel">
      <EmptyState
        icon={<MapPinOff className="h-8 w-8" />}
        title="Page not found"
        description="The page you're looking for doesn't exist or was moved."
        action={{ label: 'Back to Dashboard', onClick: () => navigate('/dashboard') }}
      />
    </div>
  )
}

export default NotFound
