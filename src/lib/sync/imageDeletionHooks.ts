import type { ImageKind } from './imagePaths'

type ReferenceChecker = () => Record<ImageKind, Set<string>>
type DeletionHook = (kind: ImageKind, ids: string[]) => Promise<void>

let checker: ReferenceChecker | null = null
let hook: DeletionHook | null = null

export const registerImageReferenceChecker = (fn: ReferenceChecker) => { checker = fn }
export const registerImageDeletionHook = (fn: DeletionHook) => { hook = fn }
export const getImageReferences = (): Record<ImageKind, Set<string>> | null => checker?.() ?? null

/** Called by local image stores after local deletion; remote cleanup is reference-aware and best-effort. */
export const notifyImagesDeleted = async (kind: ImageKind, ids: string[]): Promise<void> => {
  if (!ids.length || !hook) return
  const refs = checker?.()
  const live = refs?.[kind] ?? new Set<string>()
  const safe = ids.filter((id) => !live.has(id))
  if (!safe.length) return
  try { await hook(kind, safe) } catch { /* Local deletion already succeeded; no data loss. */ }
}
