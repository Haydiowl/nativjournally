import React, { useRef, useState, useEffect } from 'react'
import DarkSelect from '../ui/DarkSelect'
import { Bold, Italic, Underline, Link2, List, ListOrdered, RemoveFormatting } from 'lucide-react'

interface NotesEditorProps {
  onChange: (html: string) => void
  resetKey: number
  /**
   * Existing HTML shown on mount / reset (Edit Trade prepopulation).
   * Read only when `resetKey` changes so typing never moves the caret.
   */
  value?: string
}

const btnBase =
  'flex h-7 w-7 items-center justify-center rounded-md transition-colors focus:outline-none'

const NotesEditor: React.FC<NotesEditorProps> = ({ onChange, resetKey, value }) => {
  const ref = useRef<HTMLDivElement>(null)
  const [active, setActive] = useState({ bold: false, italic: false, underline: false, ol: false, ul: false })
  const [block, setBlock] = useState('Normal')

  useEffect(() => {
    if (ref.current) ref.current.innerHTML = value ?? ''
    // eslint-disable-next-line react-hooks/exhaustive-deps -- value only seeds on mount/reset
  }, [resetKey])

  const syncActive = () => {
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
  }

  const exec = (cmd: string, val?: string) => {
    ref.current?.focus()
    document.execCommand(cmd, false, val)
    syncActive()
    if (ref.current) onChange(ref.current.innerHTML)
  }

  const setFormat = (value: string) => {
    setBlock(value)
    exec('formatBlock', value === 'Normal' ? 'p' : value)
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

  const toolClass = (isActive: boolean) =>
    `${btnBase} ${isActive ? 'bg-primary-600/40 text-primary-400' : 'text-gray-500 hover:bg-gray-100 hover:text-gray-800'}`

  return (
    <div>
      <label className="mb-1.5 block text-sm font-medium text-gray-800">Notes</label>
      <div className="rounded-lg border border-line bg-elevated">
        <div className="flex flex-wrap items-center gap-1 border-b border-line px-2 py-1.5">
          <DarkSelect
            value={block}
            onChange={setFormat}
            aria-label="Text style"
            inline
            className="me-1 py-1 text-xs"
            options={[
              { value: 'Normal', label: 'Normal' },
              { value: 'H1', label: 'Heading 1' },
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
          <div className="mx-1 h-4 w-px bg-line" />
          <button type="button" title="Clear formatting" aria-label="Clear formatting" className={toolClass(false)} onMouseDown={e => e.preventDefault()} onClick={clearFormat}>
            <RemoveFormatting className="h-3.5 w-3.5" />
          </button>
        </div>
        <div
          ref={ref}
          contentEditable
          role="textbox"
          aria-multiline="true"
          aria-label="Notes"
          data-placeholder="Write your trade notes..."
          onInput={() => ref.current && onChange(ref.current.innerHTML)}
          onKeyUp={syncActive}
          onMouseUp={syncActive}
          className="min-h-[80px] px-3 py-2 text-sm text-gray-900 focus:outline-none empty:before:text-gray-500 empty:before:content-[attr(data-placeholder)]"
        />
      </div>
    </div>
  )
}

export default NotesEditor
