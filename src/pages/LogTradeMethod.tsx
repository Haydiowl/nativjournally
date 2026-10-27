import React from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { RefreshCw, FileUp, ImagePlus, ArrowLeft, BellRing } from 'lucide-react'
import PageHeader from '../components/PageHeader'
import Button from '../components/ui/Button'
import EmptyState from '../components/ui/EmptyState'

const methods: Record<string, { icon: typeof RefreshCw; title: string; description: string; points: string[] }> = {
  'broker-sync': {
    icon: RefreshCw,
    title: 'Broker / Exchange Sync',
    description: 'Auto-sync trades from your connected broker or exchange.',
    points: ['Choose a broker account', 'Pick a date range', 'Review found trades', 'Confirm the import'],
  },
  'csv-import': {
    icon: FileUp,
    title: 'CSV File Import',
    description: 'Upload a CSV export from any broker to import trades.',
    points: ['Choose a CSV file', 'Map columns to trade fields', 'Preview parsed trades', 'Confirm the import'],
  },
  'screenshot-import': {
    icon: ImagePlus,
    title: 'Chart Screenshot Import',
    description: 'Upload a chart screenshot to start a trade from it.',
    points: ['Upload a chart image', 'Review the attached draft', 'Complete the trade details', 'Save to your journal'],
  },
}

const LogTradeMethod: React.FC = () => {
  const navigate = useNavigate()
  const { methodId } = useParams<{ methodId: string }>()
  const method = methodId ? methods[methodId] : undefined

  if (!method) {
    return (
      <div className="rounded-xl border border-gray-200 bg-panel">
        <EmptyState
          title="Unknown import method"
          description="Choose one of the available methods to log a trade."
          action={{ label: 'Back to Log Trade', onClick: () => navigate('/log-trade') }}
        />
      </div>
    )
  }

  const Icon = method.icon

  return (
    <div>
      <button
        type="button"
        onClick={() => navigate('/log-trade')}
        className="mb-4 flex items-center gap-2 text-sm text-gray-600 transition-colors hover:text-gray-900"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Log Trade
      </button>
      <PageHeader title={method.title} subtitle={method.description} />
      <div className="max-w-2xl rounded-xl border border-gray-200 bg-panel p-6">
        <div className="flex items-center gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary-600/15 text-primary-400">
            <Icon className="h-6 w-6" />
          </span>
          <div>
            <p className="text-base font-semibold text-gray-900">{method.title}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-sm text-gray-500">
              <BellRing className="h-4 w-4 text-primary-400" /> This flow is under construction
            </p>
          </div>
        </div>
        <ol className="mt-5 space-y-2.5">
          {method.points.map((point, i) => (
            <li key={point} className="flex items-center gap-3 text-sm text-gray-400">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-elevated text-xs font-semibold text-gray-700">
                {i + 1}
              </span>
              {point}
            </li>
          ))}
        </ol>
        <div className="mt-6 flex justify-end border-t border-gray-100 pt-5">
          <Button variant="default" size="sm" onClick={() => navigate('/log-trade')}>
            Back to Log Trade
          </Button>
        </div>
      </div>
    </div>
  )
}

export default LogTradeMethod
