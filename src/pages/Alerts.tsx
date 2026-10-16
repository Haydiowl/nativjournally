import React, { useState } from 'react'
import { Bell, Plus, Trash2, Info } from 'lucide-react'
import { useApp } from '../context/AppContext'
import { useToast } from '../components/ui/Toast'
import PageHeader from '../components/PageHeader'
import Button from '../components/ui/Button'
import Modal from '../components/ui/Modal'
import InfoHint from '../components/ui/InfoHint'
import SectionHeader from '../components/ui/SectionHeader'
import AlertsTable, { AlertsEmptyState } from '../components/alerts/AlertsTable'
import AlertEditorModal from '../components/alerts/AlertEditorModal'
import { useAlertEngine } from '../hooks/useAlertEngine'
import { alertStatus, type AlertTrigger, type PriceAlert } from '../store/useTradeStore'

/**
 * Alerts — create, edit, toggle, and delete price alerts.
 *
 * Alerts are evaluated against prices logged in this app (no live market
 * feed). The alert store, engine, and data are never archived or deleted.
 */
const Alerts: React.FC = () => {
  const {
    alerts, trades, addAlert, updateAlert, deleteAlert, toggleAlert, resetAlert, settings,
  } = useApp()
  const toast = useToast()
  const engine = useAlertEngine()

  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<PriceAlert | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<PriceAlert | null>(null)

  const activeCount = alerts.filter(a => alertStatus(a) === 'active').length
  const triggeredCount = alerts.filter(a => alertStatus(a) === 'triggered').length

  const openCreate = () => { setEditing(null); setEditorOpen(true) }
  const openEdit = (a: PriceAlert) => { setEditing(a); setEditorOpen(true) }

  const handleSubmit = (values: { pair: string; trigger: AlertTrigger; price: number; notes: string }) => {
    if (editing) {
      updateAlert(editing.id, {
        pair: values.pair,
        trigger: values.trigger,
        price: values.price,
        notes: values.notes,
        status: 'active',
        active: true,
        triggeredAt: undefined,
      })
      toast.addToast({
        title: 'Alert updated',
        description: `${values.pair} crosses ${values.trigger} ${values.price}`,
        variant: 'info',
      })
    } else {
      addAlert({ pair: values.pair, trigger: values.trigger, price: values.price, notes: values.notes, frequency: 'once' })
      toast.addToast({
        title: 'Alert created',
        description: `${values.pair} crosses ${values.trigger} ${values.price}`,
        variant: 'success',
      })
    }
    setEditorOpen(false)
    setEditing(null)
  }

  const confirmDelete = () => {
    if (!deleteTarget) return
    deleteAlert(deleteTarget.id)
    toast.addToast({ title: 'Alert deleted', description: `${deleteTarget.pair} alert removed`, variant: 'warning' })
    setDeleteTarget(null)
  }

  return (
    <div>
      <div className="border-b border-line bg-panel/80">
        <div className="py-3">
          <PageHeader
            title={
              <span className="flex items-center gap-2">
                <Bell className="h-5 w-5 text-primary-400" aria-hidden="true" />
                Alerts
              </span>
            }
            subtitle={
              alerts.length === 0
                ? 'Price levels you are watching.'
                : `${alerts.length} ${alerts.length === 1 ? 'alert' : 'alerts'} · ${activeCount} active${triggeredCount > 0 ? ` · ${triggeredCount} triggered` : ''}`
            }
            actions={
              <Button variant="primary" size="md" className="h-9" onClick={openCreate}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add Alert
              </Button>
            }
          />
        </div>
      </div>

      <div className="pb-24 pt-4 sm:pb-6">
        {/* Honest data-source banner (§7). This app has no market feed, and the
            UI must not imply otherwise. */}
        <div className="mb-4 flex items-start gap-2 rounded-lg border border-line bg-elevated px-3 py-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
          <p className="text-xs leading-snug text-gray-500">
            <b className="text-gray-400">No live market feed is connected.</b>{' '}
            Alerts are evaluated against prices available in this app — the entry and exit prices you
            log on trades. Connect a price provider to evaluate them against the market.
          </p>
        </div>

        <section
          aria-label="Your alerts"
          className="overflow-hidden rounded-lg border border-line bg-panel"
        >
          <div className="px-4 pt-3.5">
            <SectionHeader
              heading="Your alerts"
              subtext={alerts.length === 0 ? undefined : `${alerts.length} ${alerts.length === 1 ? 'alert' : 'alerts'} on this device.`}
              info={<InfoHint content="An alert fires only when a price actually crosses your level, and fires once. Reset it to watch for the next crossing." />}
              actions={alerts.length > 0 ? (
                <Button variant="default" size="sm" className="h-8" onClick={openCreate}>
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Alert
                </Button>
              ) : undefined}
            />
          </div>

          {alerts.length === 0 ? (
            <AlertsEmptyState onAddAlert={openCreate} />
          ) : (
            <>
              {/* Table on desktop; contained scroll on tablet; the row layout is
                  legible down to mobile without page overflow (§10). */}
              <AlertsTable
                alerts={alerts}
                lastPriceFor={engine.lastPriceFor}
                provenanceLabel={engine.provenanceLabel}
                onEdit={openEdit}
                onDelete={setDeleteTarget}
                onToggle={a => toggleAlert(a.id)}
                onReset={a => {
                  resetAlert(a.id)
                  toast.addToast({ title: 'Alert re-armed', description: `${a.pair} will watch for the next crossing`, variant: 'info' })
                }}
              />

              {engine.fired.length > 0 && (
                <div className="border-t border-line px-4 py-2.5" data-testid="fired-banner">
                  <p className="text-xs text-primary-400">
                    {engine.fired.length === 1
                      ? `1 alert fired: ${engine.fired[0].pair} crossed ${engine.fired[0].condition} ${engine.fired[0].target}`
                      : `${engine.fired.length} alerts fired`}
                  </p>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      <AlertEditorModal
        isOpen={editorOpen}
        onClose={() => { setEditorOpen(false); setEditing(null) }}
        alert={editing}
        onSubmit={handleSubmit}
        trades={trades}
      />

      <Modal
        isOpen={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Delete alert?"
        description={
          deleteTarget
            ? `${deleteTarget.pair} crosses ${deleteTarget.trigger} ${deleteTarget.price} will stop being watched.`
            : undefined
        }
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>Cancel</Button>
            <Button variant="danger" onClick={confirmDelete}>
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-gray-500">
          You will no longer be notified about this alert.
        </p>
      </Modal>
    </div>
  )
}

export default Alerts