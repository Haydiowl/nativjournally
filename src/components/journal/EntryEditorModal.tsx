import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Calendar } from 'lucide-react'
import Modal from '../ui/Modal'
import Button from '../ui/Button'
import Input from '../ui/Input'
import DarkSelect from '../ui/DarkSelect'
import InfoHint from '../ui/InfoHint'
import JournalEditor, { type JournalEditorHandle } from './JournalEditor'
import VoiceNote from './VoiceNote'
import TokenInput from '../addtrade/TokenInput'
import JournalTemplatePicker from './JournalTemplatePicker'
import JournalImages from './JournalImages'
import { renderTemplateText, type JournalTemplate } from '../../data/journalTemplates'
import type { ImageRef } from '../../lib/journalImages'
import { deleteImages } from '../../lib/journalImages'
import { JOURNAL_SECTIONS, type JournalEntry, type JournalSection } from '../../data/journal'
import { useApp } from '../../context/AppContext'

const todayIso = () => new Date().toISOString().slice(0, 10)

const money = (v: number, signed = false): string =>
  `${signed && v > 0 ? '+' : ''}$${v.toFixed(2)}`

interface EntryEditorModalProps {
  isOpen: boolean
  onClose: () => void
  /** Section the entry belongs to; also the section shown when creating. */
  section: JournalSection
  /** Present when editing an existing entry. */
  entry?: JournalEntry | null
  /** Trade a NEW entry links to (Edit Trade → Journal "Write Journal Entry"). */
  defaultTradeId?: string
}

const formatDate = (iso: string): string => {
  const d = new Date(`${iso}T12:00:00`)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' })
}

const EntryEditorModal: React.FC<EntryEditorModalProps> = ({ isOpen, onClose, section, entry, defaultTradeId }) => {
  const { trades, addJournalEntry, updateJournalEntry } = useApp()
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [date, setDate] = useState(todayIso())
  const [tradeId, setTradeId] = useState('')
  const [tags, setTags] = useState<string[]>([])
  // Phase 2 §2/§3 — both optional; entries saved before Phase 2 simply lack them.
  const [images, setImages] = useState<ImageRef[]>([])
  const [templateId, setTemplateId] = useState<string | undefined>(undefined)
  const [removedImageIds, setRemovedImageIds] = useState<string[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})

  const editorRef = useRef<JournalEditorHandle>(null)
  // Edit Trade → Journal sits under a submitting modal: a double click on Save
  // must never create two identical entries. The flag clears on every open.
  const savingRef = useRef(false)

  useEffect(() => {
    if (!isOpen) return
    savingRef.current = false
    setErrors({})
    if (entry) {
      setTitle(entry.title)
      setContent(entry.content)
      setDate(entry.date)
      setTradeId(entry.tradeId ?? '')
      setTags(entry.tags ?? [])
      setImages(Array.isArray(entry.images) ? entry.images : [])
      setTemplateId(entry.templateId)
    } else {
      setTitle('')
      setContent('')
      setDate(todayIso())
      setTradeId(defaultTradeId ?? '')
      setTags([])
      setImages([])
      setTemplateId(undefined)
    }
    setRemovedImageIds([])
  }, [isOpen, entry, defaultTradeId])

  const tradeOptions = useMemo(() => {
    const sorted = [...trades].sort((a, b) => (a.date < b.date ? 1 : -1))
    return [
      { value: '', label: 'No linked trade' },
      ...sorted.map(t => ({
        value: t.id,
        label: `${t.symbol} · ${formatDate(t.date)} · ${money(t.pnl, true)}`,
      })),
    ]
  }, [trades])

  const linkedTrade = tradeId ? trades.find(t => t.id === tradeId) : undefined
  const sectionInfo = JOURNAL_SECTIONS.find(s => s.id === section)

  /** Phase 2 §3 — write the questions into the editor; nothing is persisted. */
  const applyTemplate = (text: string, template: JournalTemplate) => {
    editorRef.current?.insertText(text)
    setTemplateId(template.id)
    setErrors(p => ({ ...p, content: '' }))
  }

  const save = () => {
    const next: Record<string, string> = {}
    if (!title.trim()) next.title = 'Give your entry a short title.'
    // A voice note alone counts as content, so only an entirely empty body fails.
    const hasBody = content.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim().length > 0
    if (!hasBody) next.content = 'Write something, or record a voice note.'
    setErrors(next)
    if (Object.keys(next).length > 0) return
    if (savingRef.current) return
    savingRef.current = true

    const shared = {
      title: title.trim(),
      content,
      date,
      tradeId: tradeId || undefined,
      tags,
      images,
      templateId,
    }
    if (entry) {
      updateJournalEntry(entry.id, shared)
    } else {
      addJournalEntry({ section, ...shared })
    }
    // Only now is it safe to drop bytes for images the entry no longer uses.
    if (removedImageIds.length > 0) void deleteImages(removedImageIds)
    onClose()
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={entry ? 'Edit journal entry' : `New ${sectionInfo?.label ?? 'journal'} entry`}
      description={sectionInfo?.blurb}
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save}>{entry ? 'Save changes' : 'Save entry'}</Button>
        </>
      }
    >
      <div className="space-y-4">
        {/* §3 — the section is stated explicitly, never implicit. */}
        <div className="flex items-center gap-2 rounded-md border border-line bg-elevated px-3 py-2">
          <span className="rounded bg-primary-600/20 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-primary-400">
            {sectionInfo?.label}
          </span>
          <p className="text-xs leading-snug text-gray-500">{sectionInfo?.blurb}</p>
        </div>

        {/* Phase 2 §3 — templates. Inserting one only fills the editor. */}
        <JournalTemplatePicker onApply={applyTemplate} />

        <Input
          label="Title"
          value={title}
          onChange={e => { setTitle(e.target.value); setErrors(p => ({ ...p, title: '' })) }}
          placeholder={section === 'pre-trade' ? 'e.g. London open plan for EURUSD' : 'e.g. What I learned from the London open'}
          error={errors.title}
        />

        {/* Content area — the voice note lives inside it (Phase 3 §4). */}
        <div>
          <div className="mb-1.5 flex items-center gap-1.5">
            <span className="text-sm font-medium text-gray-800">Content</span>
            <InfoHint content="Your writing is saved exactly as typed. A voice note is appended to whatever is already here — it never replaces it." />
          </div>
          <VoiceNote onTranscribed={text => editorRef.current?.insertText(text)} onRequestTyping={() => editorRef.current?.focus()} />
          <div className="mt-2">
            <JournalEditor
              ref={editorRef}
              value={content}
              onChange={html => { setContent(html); setErrors(p => ({ ...p, content: '' })) }}
              ariaLabel="Content"
              placeholder={
                section === 'pre-trade'
                  ? 'What is your setup? Where will you enter, and what would invalidate it?'
                  : 'What happened? What did you feel, and what will you do differently?'
              }
            />
          </div>
          {errors.content && <p className="mt-1 text-xs text-red-500">{errors.content}</p>}
        </div>

        {/* Phase 2 §2 — image / screenshot attachment. */}
        <JournalImages
          refs={images}
          onChange={setImages}
          onRemoved={ids => setRemovedImageIds(prev => [...prev, ...ids])}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <div className="mb-1.5 flex items-center gap-1.5">
              <span className="text-sm font-medium text-gray-800">Link to trade</span>
              <InfoHint content="Attach a trade to compare what you planned with what actually happened, and to see the entry's P&L." />
            </div>
            <DarkSelect
              value={tradeId}
              onChange={setTradeId}
              aria-label="Link to trade"
              options={tradeOptions}
            />
            {linkedTrade && (
              <div className="mt-2 flex flex-wrap gap-3 rounded-md border border-line bg-elevated px-2.5 py-1.5 text-[11px]">
                <span className="text-gray-500">Side <b className="text-gray-900">{linkedTrade.side.toUpperCase()}</b></span>
                <span className="text-gray-500">Entry <b className="text-gray-900">{linkedTrade.entryPrice}</b></span>
                <span className="text-gray-500">Exit <b className="text-gray-900">{linkedTrade.exitPrice}</b></span>
                <span className={linkedTrade.pnl >= 0 ? 'text-green-600' : 'text-red-600'}>
                  {money(linkedTrade.pnl, true)}
                </span>
              </div>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-800" htmlFor="je-date">
              Date
            </label>
            <div className="relative">
              <input
                id="je-date"
                type="date"
                value={date}
                max={todayIso()}
                onChange={e => setDate(e.target.value || todayIso())}
                className="w-full rounded-md border border-line bg-elevated px-3 py-2 text-sm text-gray-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
              <Calendar className="pointer-events-none absolute right-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500" aria-hidden="true" />
            </div>
          </div>
        </div>

        <div>
          <TokenInput
            label="Tags"
            hint="Press Enter to add. Used to group and filter entries."
            placeholder="e.g. FVG, Order Block, NFP"
            values={tags}
            onChange={setTags}
            suggestions={['breakout', 'fvg', 'order-block', 'nfp', 'discipline', 'patience', 'revenge', 'overtrading']}
          />
        </div>
      </div>
    </Modal>
  )
}

export default EntryEditorModal