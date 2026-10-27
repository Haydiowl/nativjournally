import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useApp } from '../context/AppContext'
import { alertStatus } from '../store/useTradeStore'
import { evaluatePriceTick, type EvaluableAlert, type TriggeredAlert } from '../lib/alertEngine'
import {
  createPriceFeed, indicativePrice, LIVE_FEED_AVAILABLE,
  PROVENANCE_LABEL, type PriceFeed, type PriceProvenance, type PriceTick,
} from '../lib/priceSource'
import type { Trade } from '../data/trades'

/**
 * Alert engine hook (Phase 5 §6/§7/§8).
 *
 * Prices enter through a `PriceFeed`. The only genuine price observations this
 * application has are the prices the trader logs on a trade, so those are fed
 * in — labelled honestly as `trade-observation`, never as a live feed. A real
 * provider would call the same `observe()` and nothing else would change.
 */
export const useAlertEngine = () => {
  const { trades, alerts, applyAlertTick, addNotification, settings } = useApp()

  // One feed for the app's lifetime.
  const feedRef = useRef<PriceFeed | null>(null)
  if (!feedRef.current) feedRef.current = createPriceFeed()
  const feed = feedRef.current

  const [fired, setFired] = useState<TriggeredAlert[]>([])
  const [lastTicks, setLastTicks] = useState<PriceTick[]>([])
  /** Latest alerts, read by the tick handler without re-subscribing. */
  const alertsRef = useRef(alerts)
  alertsRef.current = alerts

  /**
   * Prices the trader logged, in chronological order.
   *
   * Order matters: the engine detects crossings by comparing consecutive prices,
   * and `trades` is stored newest-first, so feeding it as-is would make prices
   * jump backwards in time and manufacture crossings that never happened.
   */
  const observedPrices = useMemo(() => {
    const ordered = [...(trades as Trade[])].sort((a, b) =>
      a.date === b.date ? 0 : a.date < b.date ? -1 : 1)
    const out: { symbol: string; price: number; at: string }[] = []
    for (const t of ordered) {
      for (const price of [t.entryPrice, t.exitPrice]) {
        if (!Number.isFinite(price) || price <= 0) continue
        out.push({ symbol: t.symbol, price, at: `${t.date}T00:00:00.000Z` })
      }
    }
    return out
  }, [trades])

  useEffect(() => {
    /** Evaluate one incoming tick against the current alert set. */
    const ingest = (tick: PriceTick) => {
      const current = alertsRef.current.map(a => ({
        id: a.id,
        pair: a.pair,
        condition: a.trigger,
        price: a.price,
        status: alertStatus(a),
        lastPrice: a.lastPrice,
        triggeredAt: a.triggeredAt,
      } satisfies EvaluableAlert))

      const now = new Date().toISOString()
      const { fired: triggered, updates } = evaluatePriceTick(current, tick.symbol, tick.price, now)
      applyAlertTick(updates, triggered.map(t => t.alertId), now)

      if (triggered.length > 0) {
        setFired(prev => [...triggered, ...prev].slice(0, 50))
        if (settings.notifyAlerts) {
          for (const t of triggered) {
            addNotification({
              title: `Price alert: ${t.pair}`,
              description: `${t.pair} crossed ${t.condition} ${t.target} (now ${t.price})`,
              type: 'warning',
              read: false,
              timestamp: now,
            })
          }
        }
      }
    }

    // Subscribe BEFORE feeding, otherwise every price observed at mount has no
    // listener attached and the engine never sees it.
    const stopTicks = feed.onTick(ingest)
    const stopHistory = feed.subscribe(setLastTicks)

    for (const p of observedPrices) {
      feed.observe({ symbol: p.symbol, price: p.price, at: p.at, provenance: 'trade-observation' })
    }

    return () => { stopTicks(); stopHistory() }
    // `observedPrices` is the trigger; alerts/settings are read through the ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [feed, observedPrices, applyAlertTick, addNotification, settings.notifyAlerts])

  const lastPriceFor = useCallback((pair: string) => {
    const observed = feed.last(pair)
    if (observed) {
      return { price: observed.price, at: observed.at, provenance: observed.provenance as PriceProvenance }
    }
    const indicative = indicativePrice(pair)
    return indicative !== undefined
      ? { price: indicative, at: '', provenance: 'reference-rate' as PriceProvenance }
      : null
  }, [feed])

  const dismissFired = useCallback((id?: string) => {
    setFired(prev => (id ? prev.filter(f => f.alertId !== id) : []))
  }, [])

  return {
    feed,
    isLive: LIVE_FEED_AVAILABLE,
    provenanceLabel: PROVENANCE_LABEL,
    fired,
    dismissFired,
    lastPriceFor,
    lastTicks,
  }
}