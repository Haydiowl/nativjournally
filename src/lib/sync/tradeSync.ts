import { getAuthSession, getSession } from '../session'
import { isEmailVerified } from '../auth/helpers'
import { assertStagingWriteTarget, STAGING_PROJECT_REF } from './guards'
import { getSupabaseClient } from '../supabase/client'

export interface LocalTrade {
  id: string
  date: string
  symbol: string
  side: 'buy' | 'sell'
  quantity: number
  entryPrice: number
  exitPrice: number
  pnl: number
  pnlPercent: number
  strategy: string
  notes: string
  status: 'open' | 'closed'
  tags: string[]
  mistakes: string[]
  portfolio?: string
  portfolioId?: string
  fee?: number
  stopLoss?: number
  targets?: number[]
  confidence?: [number, number]
  time?: string
  leverage?: number
  source?: 'manual' | 'broker' | 'csv' | 'screenshot'
  biasSituation?: string
  entrySituation?: string
  timeframe?: string
  takeAgain?: 'yes' | 'no' | 'maybe'
  riskReward?: number
  mood?: string
  planFollowed?: 'yes' | 'no' | 'partial'
  planChecks?: Record<string, boolean>
  [k: string]: unknown
}

export interface RemoteTradeRow {
  id: string
  user_id: string
  portfolio_id: string | null
  portfolio_name_snapshot: string | null
  trade_date: string
  trade_time: string | null
  symbol: string
  side: 'buy' | 'sell'
  quantity: number | string
  entry_price: number | string
  exit_price: number | string | null
  pnl: number | string | null
  pnl_percent: number | string | null
  strategy: string | null
  notes: string | null
  status: 'open' | 'closed'
  tags: string[]
  mistakes: string[]
  fee: number | string | null
  stop_loss: number | string | null
  targets: Array<number | string> | null
  confidence_low: number | null
  confidence_high: number | null
  source: string | null
  bias_situation: string | null
  entry_situation: string | null
  timeframe: string | null
  take_again: string | null
  risk_reward: number | string | null
  mood: string | null
  plan_followed: string | null
  plan_checks: Record<string, unknown>
  leverage: number | string | null
  source_local_id: string | null
  created_at: string
  updated_at: string
}

const sanitizeError = (err: unknown): string => {
  if (!err || typeof err !== 'object') return 'Unknown error'
  const msg = typeof (err as any).message === 'string' ? (err as any).message : 'Unknown error'
  return msg.replace(/bearer\s+[^\s]+/gi, 'Bearer [redacted]').slice(0, 240)
}

const canWrite = (): boolean => {
  if (getSession() !== 'active') return false
  const session = getAuthSession()
  if (!session?.user?.id) return false
  return isEmailVerified(session)
}

const n = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null)

async function resolvePortfolioRemoteId(userId: string, sourceLocalId: string | undefined): Promise<string | null> {
  if (!sourceLocalId) return null
  const supabase = getSupabaseClient() as any
  const { data } = await supabase.from('portfolios').select('id').eq('user_id', userId).eq('source_local_id', sourceLocalId).maybeSingle()
  return (data as any)?.id ?? null
}

export const toRemoteTrade = async (t: LocalTrade, userId: string) => {
  const portfolioId = await resolvePortfolioRemoteId(userId, t.portfolioId)
  return {
    user_id: userId,
    portfolio_id: portfolioId,
    portfolio_name_snapshot: t.portfolio ?? null,
    trade_date: t.date,
    trade_time: t.time || null,
    symbol: t.symbol,
    side: t.side,
    quantity: t.quantity,
    entry_price: t.entryPrice,
    exit_price: t.exitPrice ?? null,
    pnl: t.pnl ?? null,
    pnl_percent: t.pnlPercent ?? null,
    strategy: t.strategy ?? null,
    notes: t.notes ?? null,
    status: t.status,
    tags: Array.isArray(t.tags) ? t.tags : [],
    mistakes: Array.isArray(t.mistakes) ? t.mistakes : [],
    fee: t.fee ?? null,
    stop_loss: t.stopLoss ?? null,
    targets: Array.isArray(t.targets) ? t.targets : [],
    confidence_low: Array.isArray(t.confidence) ? t.confidence[0] ?? null : null,
    confidence_high: Array.isArray(t.confidence) ? t.confidence[1] ?? null : null,
    source: t.source ?? null,
    bias_situation: t.biasSituation ?? null,
    entry_situation: t.entrySituation ?? null,
    timeframe: t.timeframe ?? null,
    take_again: t.takeAgain ?? null,
    risk_reward: t.riskReward ?? null,
    mood: t.mood ?? null,
    plan_followed: t.planFollowed ?? null,
    plan_checks: t.planChecks && typeof t.planChecks === 'object' ? t.planChecks : {},
    leverage: t.leverage ?? null,
    source_local_id: t.id,
    updated_at: new Date().toISOString(),
  }
}

export const pullRemoteTrades = async (expectedRef = STAGING_PROJECT_REF): Promise<{ ok: boolean; rows: RemoteTradeRow[]; error?: string }> => {
  try {
    assertStagingWriteTarget(expectedRef)
    const session = getAuthSession()
    if (getSession() !== 'active' || !session?.user?.id) return { ok: false, rows: [], error: 'No active session' }
    const supabase = getSupabaseClient() as any
    const { data, error } = await supabase
      .from('trades')
      .select('*')
      .eq('user_id', session.user.id)
      .order('trade_date', { ascending: false })
    if (error) return { ok: false, rows: [], error: sanitizeError(error) }
    return { ok: true, rows: (data ?? []) as RemoteTradeRow[] }
  } catch (e) {
    return { ok: false, rows: [], error: sanitizeError(e) }
  }
}

export const pushTrade = async (trade: LocalTrade, expectedRef = STAGING_PROJECT_REF): Promise<{ ok: boolean; action: string; error?: string; remoteId?: string }> => {
  try {
    assertStagingWriteTarget(expectedRef)
    if (!canWrite()) return { ok: false, action: 'skipped', error: 'unverified_or_no_session' }
    const userId = getAuthSession()?.user?.id
    if (!userId) return { ok: false, action: 'skipped', error: 'no_session' }
    const payload = await toRemoteTrade(trade, userId)
    const supabase = getSupabaseClient() as any
    const { data, error } = await supabase
      .from('trades')
      .upsert(payload, { onConflict: 'user_id,source_local_id' })
      .select('id,source_local_id')
      .maybeSingle()
    if (error) return { ok: false, action: 'error', error: sanitizeError(error) }
    return { ok: true, action: 'pushed', remoteId: (data as any)?.id }
  } catch (e) {
    return { ok: false, action: 'error', error: sanitizeError(e) }
  }
}

export const deleteRemoteTrade = async (sourceLocalId: string, expectedRef = STAGING_PROJECT_REF): Promise<{ ok: boolean; action: string; error?: string }> => {
  try {
    assertStagingWriteTarget(expectedRef)
    if (!canWrite()) return { ok: false, action: 'skipped', error: 'unverified_or_no_session' }
    const userId = getAuthSession()?.user?.id
    if (!userId) return { ok: false, action: 'skipped', error: 'no_session' }
    const supabase = getSupabaseClient() as any
    const { error } = await supabase.from('trades').delete().eq('user_id', userId).eq('source_local_id', sourceLocalId)
    if (error) return { ok: false, action: 'error', error: sanitizeError(error) }
    return { ok: true, action: 'deleted' }
  } catch (e) {
    return { ok: false, action: 'error', error: sanitizeError(e) }
  }
}

export const mergeRemoteTradesIntoLocal = <T extends LocalTrade>(local: T[], remote: RemoteTradeRow[]): T[] => {
  const bySource = new Map<string, RemoteTradeRow>()
  for (const r of remote) { if (r.source_local_id) bySource.set(r.source_local_id, r) }
  const merged: T[] = local.map(t => {
    const r = bySource.get(t.id)
    if (!r) return t
    return {
      ...t,
      date: r.trade_date,
      time: r.trade_time ?? undefined,
      symbol: r.symbol,
      side: r.side,
      quantity: n(r.quantity) ?? t.quantity,
      entryPrice: n(r.entry_price) ?? t.entryPrice,
      exitPrice: n(r.exit_price) ?? t.exitPrice,
      pnl: n(r.pnl) ?? t.pnl,
      pnlPercent: n(r.pnl_percent) ?? t.pnlPercent,
      strategy: r.strategy ?? t.strategy,
      notes: r.notes ?? t.notes,
      status: r.status,
      tags: Array.isArray(r.tags) ? r.tags : t.tags,
      mistakes: Array.isArray(r.mistakes) ? r.mistakes : t.mistakes,
      portfolio: r.portfolio_name_snapshot ?? t.portfolio,
      fee: n(r.fee) ?? undefined,
      stopLoss: n(r.stop_loss) ?? undefined,
      targets: Array.isArray(r.targets) ? r.targets.map(x => Number(x)).filter(Number.isFinite) : t.targets,
      confidence: (r.confidence_low != null && r.confidence_high != null) ? [Number(r.confidence_low), Number(r.confidence_high)] as [number, number] : t.confidence,
      source: (r.source as any) ?? t.source,
      biasSituation: r.bias_situation ?? undefined,
      entrySituation: r.entry_situation ?? undefined,
      timeframe: r.timeframe ?? undefined,
      takeAgain: (r.take_again as any) ?? undefined,
      riskReward: n(r.risk_reward) ?? undefined,
      mood: r.mood ?? undefined,
      planFollowed: (r.plan_followed as any) ?? undefined,
      planChecks: (r.plan_checks && typeof r.plan_checks === 'object') ? r.plan_checks as any : t.planChecks,
      leverage: n(r.leverage) ?? undefined,
    }
  })
  const localIds = new Set(local.map(t => t.id))
  for (const r of remote) {
    if (!r.source_local_id || localIds.has(r.source_local_id)) continue
    merged.push({
      id: r.source_local_id,
      date: r.trade_date,
      time: r.trade_time ?? undefined,
      symbol: r.symbol,
      side: r.side,
      quantity: n(r.quantity) ?? 0,
      entryPrice: n(r.entry_price) ?? 0,
      exitPrice: n(r.exit_price) ?? 0,
      pnl: n(r.pnl) ?? 0,
      pnlPercent: n(r.pnl_percent) ?? 0,
      strategy: r.strategy ?? '',
      notes: r.notes ?? '',
      status: r.status,
      tags: Array.isArray(r.tags) ? r.tags : [],
      mistakes: Array.isArray(r.mistakes) ? r.mistakes : [],
      portfolio: r.portfolio_name_snapshot ?? undefined,
      fee: n(r.fee) ?? undefined,
      stopLoss: n(r.stop_loss) ?? undefined,
      targets: Array.isArray(r.targets) ? r.targets.map(x => Number(x)).filter(Number.isFinite) : undefined,
      confidence: (r.confidence_low != null && r.confidence_high != null) ? [Number(r.confidence_low), Number(r.confidence_high)] as [number, number] : undefined,
      source: (r.source as any) ?? undefined,
      biasSituation: r.bias_situation ?? undefined,
      entrySituation: r.entry_situation ?? undefined,
      timeframe: r.timeframe ?? undefined,
      takeAgain: (r.take_again as any) ?? undefined,
      riskReward: n(r.risk_reward) ?? undefined,
      mood: r.mood ?? undefined,
      planFollowed: (r.plan_followed as any) ?? undefined,
      planChecks: (r.plan_checks && typeof r.plan_checks === 'object') ? r.plan_checks as any : undefined,
      leverage: n(r.leverage) ?? undefined,
    } as unknown as T)
  }
  return merged
}
