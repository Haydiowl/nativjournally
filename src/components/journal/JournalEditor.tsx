import React, { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import DarkSelect from '../ui/DarkSelect'
import { Bold, Italic, Underline, Link2, List, ListOrdered, ListChecks, RemoveFormatting } from 'lucide-react'

export interface JournalEditorHandle {
  /**
   * Insert plain text at the current caret WITHOUT discarding existing content.
   *
   * Phase 3 §4 requires the voice-note transcription to be added to whatever the
   * user has already typed. This never overwrites: if the editor is empty the
   * text becomes the content, otherwise it is appended after a blank line (or
   * dropped at the caret when the user had focus inside the editor).
   */
  insertText: (text: string) => void
  focus: () => void
  getHtml: () => string
}

interface JournalEditorProps {
  /** Current HTML. Changes from the parent are applied only when they differ. */
  value: string
  onChange: (html: string) => void
  placeholder?: string
  ariaLabel?: string
  minHeight?: string
  className?: string
}

const btnBase =
  'flex h-7 w-7 items-center justify-center rounded-md transition-colors focus:outline-none'

/**
 * Journal content editor.
 *
 * Uses the same contentEditable + `document.execCommand` approach as the
 * existing trade NotesEditor, so the HTML it produces stays interchangeable with
 * `Trade.notes` — that is what lets migrated entries round-trip untouched. It
 * adds the two things the Journal needs and NotesEditor lacks: a controlled
 * `value` (so an existing entry can be opened for editing) and an imperative
 * `insertText` used by the voice note.
 */
const JournalEditor = forwardRef<JournalEditorHandle, JournalEditorProps>(
  ({ value, onChange, placeholder = 'Write your thoughts…', ariaLabel = 'Content', minHeight = 'min-h-[140px]', className = '' }, ref) => {
    const editorRef = useRef<HTMLDivElement>(null)
    const [active, setActive] = useState({ bold: false, italic: false, underline: false, ol: false, ul: false })
    const [block, setBlock] = useState('Normal')
    // The last HTML this editor emitted. Starts as null (not `value`) so the very
    // first effect seeds the DOM — initialising it to `value` made the editor
    // render empty when opening an existing entry for editing.
    const lastEmitted = useRef<string | null>(null)

    useEffect(() => {
      const el = editorRef.current
      if (!el) return
      if (el.innerHTML === value) { lastEmitted.current = value; return }
      // Only adopt the value when it did not come from this editor, otherwise a
      // parent re-render would reset the caret mid-typing.
      if (value !== lastEmitted.current) {
        el.innerHTML = value
        lastEmitted.current = value
      }
    }, [value])

    const emit = useCallback(() => {
      const el = editorRef.current
      if (!el) return
      lastEmitted.current = el.innerHTML
      onChange(el.innerHTML)
    }, [onChange])

    const syncActive = useCallback(() => {
      try {
        setActive({
          bold: document.queryCommandState('bold'),
          italic: document.queryCommandState('italic'),
          underline: document.queryCommandState('underline'),
          ol: document.queryCommandState('insertOrderedList'),
          ul: document.queryCommandState('insertUnorderedList'),
        })
      } catch {
        /* queryCommandState unsupported */
      }
    }, [])

    const exec = useCallback((cmd: string, val?: string) => {
      editorRef.current?.focus()
      document.execCommand(cmd, false, val)
      syncActive()
      emit()
    }, [emit, syncActive])

    const setFormat = (v: string) => {
      setBlock(v)
      exec('formatBlock', v === 'Normal' ? 'p' : v)
    }

    const addLink = () => {
      const url = window.prompt('Enter URL')
      if (url) exec('createLink', url)
    }

    const clearFormat = () => {
      exec('removeFormat')
      setBlock('Normal')
      exec('formatBlock', 'p')
    }

    /** Plain text of the editor, used to decide append vs. insert. */
    const currentText = (): string => (editorRef.current?.innerText ?? '').trim()

    const insertText = useCallback((text: string) => {
      const el = editorRef.current
      const clean = text.trim()
      if (!el || !clean) return

      const paragraphs = clean.split(/\n{2,}/).map(p => p.trim()).filter(Boolean)
      const html = paragraphs
        .map(p => `<p>${p.replace(/\n/g, '<br>').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`)
        .join('')

      const hasContent = currentText().length > 0
      if (!hasContent) {
        // Empty editor: the transcription simply becomes the content.
        el.innerHTML = html
        emit()
        el.focus()
        return
      }

      // Content already exists — append after it. Never replace.
      const focusInside = el.contains(document.activeElement)
      if (focusInside) {
        document.execCommand('insertHTML', false, `<br><br>${html}`)
        emit()
        return
      }
      el.innerHTML = `${el.innerHTML}${html}`
      emit()
      // Keep the viewport where the user was working.
      const caret = el.lastElementChild
      if (caret) {
        const range = document.createRange()
        range.selectNodeContents(caret)
        range.collapse(false)
        const sel = window.getSelection()
        sel?.removeAllRanges()
        sel?.addRange(range)
      }
      el.focus()
    }, [emit])

    useImperativeHandle(ref, () => ({
      insertText,
      focus: () => editorRef.current?.focus(),
      getHtml: () => editorRef.current?.innerHTML ?? '',
    }), [insertText])

    const toolClass = (isActive: boolean) =>
      `${btnBase} ${isActive ? 'bg-primary-600/40 text-primary-400' : 'text-[#9CA3AF] hover:bg-[#2B2F36] hover:text-white'}`

    return (
      <div className={`overflow-hidden rounded-lg border border-line bg-elevated ${className}`}>
        <div className="flex flex-wrap items-center gap-1 border-b border-line px-2 py-1.5">
          <DarkSelect
            value={block}
            onChange={setFormat}
            aria-label="Text style"
            inline
            className="me-1 py-1 text-xs"
            options={[
              { value: 'Normal', label: 'Normal' },
              { value: 'H2', label: 'Heading 2' },
              { value: 'H3', label: 'Heading 3' },
            ]}
          />
          <button type="button" title="Bold" aria-label="Bold" className={toolClass(active.bold)} onMouseDown={e => e.preventDefault()} onClick={() => exec('bold')}>
            <Bold className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Italic" aria-label="Italic" className={toolClass(active.italic)} onMouseDown={e => e.preventDefault()} onClick={() => exec('italic')}>
            <Italic className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Underline" aria-label="Underline" className={toolClass(active.underline)} onMouseDown={e => e.preventDefault()} onClick={() => exec('underline')}>
            <Underline className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Link" aria-label="Insert link" className={toolClass(false)} onMouseDown={e => e.preventDefault()} onClick={addLink}>
            <Link2 className="h-3.5 w-3.5" />
          </button>
          <div className="mx-1 h-4 w-px bg-line" />
          <button type="button" title="Ordered list" aria-label="Ordered list" className={toolClass(active.ol)} onMouseDown={e => e.preventDefault()} onClick={() => exec('insertOrderedList')}>
            <ListOrdered className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Bullet list" aria-label="Bullet list" className={toolClass(active.ul)} onMouseDown={e => e.preventDefault()} onClick={() => exec('insertUnorderedList')}>
            <List className="h-3.5 w-3.5" />
          </button>
          <button type="button" title="Checklist" aria-label="Checklist" className={toolClass(false)} onMouseDown={e => e.preventDefault()} onClick={() => exec('insertUnorderedList')}>
            <ListChecks className="h-3.5 w-3.5" />
          </button>
          <div className="mx-1 h-4 w-px bg-line" />
          <button type="button" title="Clear formatting" aria-label="Clear formatting" className={toolClass(false)} onMouseDown={e => e.preventDefault()} onClick={clearFormat}>
            <RemoveFormatting className="h-3.5 w-3.5" />
          </button>
        </div>
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label={ariaLabel}
          data-placeholder={placeholder}
          onInput={emit}
          onKeyUp={syncActive}
          onMouseUp={syncActive}
          className={`${minHeight} px-3 py-2.5 text-sm leading-relaxed text-gray-900 focus:outline-none empty:before:text-gray-500 empty:before:content-[attr(data-placeholder)]`}
        />
      </div>
    )
  }
)

JournalEditor.displayName = 'JournalEditor'

export default JournalEditor