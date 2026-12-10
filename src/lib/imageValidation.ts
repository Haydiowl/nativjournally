export const MAX_IMAGE_BYTES = 25 * 1024 * 1024
const ALLOWED = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])

/** Matches the private storage bucket allow-list and size limit (Stage A). */
export const validateImageFile = (file: File): void => {
  if (!ALLOWED.has(file.type)) throw new Error('Only PNG, JPEG, WEBP and GIF images are supported.')
  if (file.size <= 0) throw new Error('That image is empty.')
  if (file.size > MAX_IMAGE_BYTES) throw new Error('Images must be 25 MB or smaller.')
}
