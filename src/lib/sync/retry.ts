export interface RetryOptions {
  attempts?: number
  baseMs?: number
  /** Return false to stop retrying permanent failures. */
  shouldRetry?: (err: unknown) => boolean
}

export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const attempts = Math.max(1, opts.attempts ?? 2)
  const baseMs = Math.max(0, opts.baseMs ?? 200)
  let lastErr: any
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn()
    } catch (e) {
      lastErr = e
      if (i < attempts - 1 && (opts.shouldRetry?.(e) ?? true) && baseMs > 0) {
        await new Promise((r) => setTimeout(r, baseMs * Math.pow(2, i)))
      } else if (i < attempts - 1 && opts.shouldRetry && !opts.shouldRetry(e)) {
        throw e
      }
    }
  }
  throw lastErr
}
