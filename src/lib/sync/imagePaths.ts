const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const ID_RE = /^[A-Za-z0-9_-]{1,128}$/
const EXT_RE = /\.(png|jpg|jpeg|webp|gif)$/

export type ImageKind = 'journal' | 'trade'
export type ImageExt = 'png' | 'jpg' | 'jpeg' | 'webp' | 'gif'

const MIME_TO_EXT: Record<string, ImageExt> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
}
const EXT_MIME: Record<ImageExt, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
}

/** Normalize to a lowercase, policy-approved extension. Never trust the supplied filename casing. */
export const normalizeImageExtension = (mime: string, fileName?: string): ImageExt => {
  const fromMime = MIME_TO_EXT[String(mime ?? '').toLowerCase().trim()]
  if (fromMime) return fromMime
  const raw = String(fileName ?? '').toLowerCase()
  const m = raw.match(EXT_RE)
  if (!m) throw new Error('Unsupported image type')
  return m[1] as ImageExt
}

export const normalizedMime = (ext: ImageExt): string => EXT_MIME[ext]

export const buildImagePath = (kind: ImageKind, userId: string, imageId: string, mime: string, fileName?: string): string => {
  if (!UUID_RE.test(String(userId ?? ''))) throw new Error('Invalid user scope')
  if (!ID_RE.test(String(imageId ?? ''))) throw new Error('Invalid image id')
  const ext = normalizeImageExtension(mime, fileName)
  const objectId = `${imageId}.${ext}`
  return kind === 'journal' ? `${userId}/${objectId}` : `${userId}/trades/${objectId}`
}

/** Same constraints as the deployed Stage B policies. Rejects traversal and cross-user paths. */
export const assertOwnedImagePath = (kind: ImageKind, userId: string, path: string): void => {
  if (!UUID_RE.test(String(userId ?? ''))) throw new Error('Invalid user scope')
  const expectedPrefix = kind === 'journal' ? `${userId}/` : `${userId}/trades/`
  if (typeof path !== 'string' || !path.startsWith(expectedPrefix)) throw new Error('Object path is not owned by the current user')
  if (path.includes('..') || path.startsWith('/') || path.includes('//')) throw new Error('Invalid object path')
  const tail = path.slice(expectedPrefix.length)
  if (!EXT_RE.test(tail)) throw new Error('Invalid object path')
  const base = tail.replace(EXT_RE, '')
  if (!ID_RE.test(base)) throw new Error('Invalid image id in path')
}

export const bucketFor = (kind: ImageKind): string => kind === 'journal' ? 'journal-images' : 'trade-images'
