/** Short relative timestamp, e.g. "just now", "5m ago", "3h ago", "Jan 14". */
export const formatRelativeTime = (iso: string, now = new Date()): string => {
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return ''
  const diffMs = now.getTime() - then
  if (diffMs < 0) return 'just now'
  const minutes = Math.floor(diffMs / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  if (days < 7) return `${days}d ago`
  return new Date(then).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
