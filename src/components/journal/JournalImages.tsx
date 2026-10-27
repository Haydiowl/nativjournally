import React, { useEffect, useRef, useState } from 'react'
import { ImagePlus, X, RefreshCw, AlertTriangle } from 'lucide-react'
import InfoHint from '../ui/InfoHint'
import {
  formatBytes, getImageDataUrl, isImageStorageAvailable,
  putImage, type ImageRef,
} from '../../lib/journalImages'

interface JournalImagesProps {
  refs: ImageRef[]
  onChange: (refs: ImageRef[]) => void
  /** Ids removed in this editing session, to be cleaned up on save. */
  onRemoved?: (ids: string[]) => void
}

const MAX_BYTES = 5 * 1024 * 1024

/**
 * Image / screenshot section for a journal entry (Phase 2 §2).
 *
 * Select, preview, remove and replace. Real files via FileReader — no placeholder
 * and no fake progress. Bytes go to IndexedDB (see `journalImages.ts` for why
 * they are deliberately not in the localStorage envelope).
 */
const JournalImages: React.FC<JournalImagesProps> = ({ refs, onChange, onRemoved }) => {
  const [previews, setPreviews] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [available, setAvailable] = useState(true)
  const inputRef = useRef<HTMLInputElement>(null)
  /** Which image the next pick replaces; undefined means "add". */
  const replaceIdRef = useRef<string | undefined>(undefined)

  // Load previews for whatever the entry currently references.
  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const next: Record<string, string> = {}
      for (const r of refs) {
        const url = await getImageDataUrl(r.id)
        if (url) next[r.id] = url
      }
      if (!cancelled) setPreviews(next)
    }
    void load()
    return () => { cancelled = true }
  }, [refs])

  useEffect(() => { setAvailable(isImageStorageAvailable()) }, [])

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    const file = files[0]
    setBusy(true)
    setError('')
    try {
      if (!file.type.startsWith('image/')) throw new Error('Choose an image file.')
      if (file.size > MAX_BYTES) throw new Error(`That image is ${formatBytes(file.size)} — the limit is 5 MB.`)

      const ref = await putImage(file)
      const replaceId = replaceIdRef.current
      replaceIdRef.current = undefined

      if (replaceId) {
        // Replace: drop the old reference. Its bytes are deleted on save only.
        onRemoved?.([replaceId])
        onChange(refs.map(r => (r.id === replaceId ? ref : r)))
      } else {
        onChange([...refs, ref])
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That image could not be added.')
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const remove = (id: string) => {
    // Bytes are cleaned up when the entry is saved, so cancelling keeps them.
    onRemoved?.([id])
    onChange(refs.filter(r => r.id !== id))
  }

  const startReplace = (id: string) => {
    replaceIdRef.current = id
    inputRef.current?.click()
  }

  return (
    <div>
      <div className="mb-1.5 flex items-center gap-1.5">
        <span className="text-sm font-medium text-gray-800">Images</span>
        <InfoHint content="Attach a chart screenshot or photo. Images are stored on this device, separately from your journal text, so they never take up your browser's text storage." />
        <span className="text-xs text-gray-500">Optional</span>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        aria-label="Add image"
        className="hidden"
        onChange={e => { void handleFiles(e.target.files) }}
      />

      {refs.length === 0 ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
          aria-label="Add image"
          className="flex w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-line bg-elevated px-4 py-6 text-center transition-colors hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-60"
        >
          <ImagePlus className="h-5 w-5 text-gray-500" aria-hidden="true" />
          <span className="text-sm font-medium text-gray-400">{busy ? 'Adding…' : 'Add an image'}</span>
          <span className="text-xs text-gray-500">Chart screenshot or photo · up to 5 MB</span>
        </button>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {refs.map(ref => (
            <li key={ref.id} className="group relative overflow-hidden rounded-lg border border-line bg-elevated">
              <div className="flex aspect-[4/3] w-full items-center justify-center bg-black/20">
                {previews[ref.id] ? (
                  <img
                    src={previews[ref.id]}
                    alt={ref.name}
                    className="h-full w-full object-cover"
                    data-testid="journal-image-preview"
                  />
                ) : (
                  <span className="px-2 text-center text-[11px] text-gray-500">
                    {busy ? 'Loading…' : 'Preview unavailable'}
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                <span className="min-w-0 flex-1 truncate text-[11px] text-gray-500" title={ref.name}>
                  {ref.name} · {formatBytes(ref.size)}
                </span>
                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => startReplace(ref.id)}
                    aria-label={`Replace ${ref.name}`}
                    title="Replace"
                    className="rounded p-1 text-gray-500 transition-colors hover:bg-white/5 hover:text-gray-900"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(ref.id)}
                    aria-label={`Remove ${ref.name}`}
                    title="Remove"
                    className="rounded p-1 text-gray-500 transition-colors hover:bg-red-500/10 hover:text-red-600"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </li>
          ))}
          <li>
            <button
              type="button"
              disabled={busy}
              onClick={() => { replaceIdRef.current = undefined; inputRef.current?.click() }}
              aria-label="Add another image"
              className="flex h-full w-full flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-line bg-elevated px-3 py-4 text-center transition-colors hover:border-gray-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-60"
            >
              <ImagePlus className="h-5 w-5 text-gray-500" aria-hidden="true" />
              <span className="text-xs text-gray-500">{busy ? 'Adding…' : 'Add another'}</span>
            </button>
          </li>
        </ul>
      )}

      {error && (
        <p className="mt-2 flex items-start gap-1.5 rounded-md border border-red-500/50 bg-red-500/10 px-2.5 py-1.5 text-xs text-red-400">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}

      {!available && (
        <p className="mt-2 text-xs text-yellow-500">
          Image storage is unavailable in this browser, so images will disappear when you close the tab.
          Your journal text is still saved normally.
        </p>
      )}
    </div>
  )
}

export default JournalImages
