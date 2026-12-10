export type TradeTab = 'orders' | 'journal'

export interface ImageItem {
  name: string
  url: string
  /** Stable durable image ID when stored in IndexedDB. */
  id?: string
  mime?: string
  size?: number
  /** True for legacy URL references that could not be converted to durable records. */
  isLegacy?: boolean
}

export interface OrderRow {
  id: string
  price: string
  amount: string
  live: boolean
  at?: string
}

export const uid = () => Math.random().toString(36).slice(2, 9)

export const num = (s: string): number => {
  const v = Number(String(s).replace(/[^0-9.-]/g, ''))
  return Number.isFinite(v) ? v : 0
}

export const round2 = (n: number) => Math.round(n * 100) / 100

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const formatDateTime = (iso: string): string => {
  const d = new Date(iso)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getDate())} ${MONTHS[d.getMonth()]} ${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export const stripHtml = (html: string): string => {
  if (!html.includes('<')) return html
  const div = document.createElement('div')
  div.innerHTML = html
  return div.textContent || ''
}
