import React, { useState } from 'react'
import { LayoutTemplate, X } from 'lucide-react'
import InfoHint from '../ui/InfoHint'
import { JOURNAL_TEMPLATES, renderTemplateText, type JournalTemplate } from '../../data/journalTemplates'

interface JournalTemplatePickerProps {
  /** Inserts the template's questions into the content editor. */
  onApply: (text: string, template: JournalTemplate) => void
  disabled?: boolean
}

/**
 * Template selector (Phase 2 §3).
 *
 * Applying a template only writes its questions into the content editor — it
 * never saves an entry, and the user can edit the result before saving. These are
 * fixed human-written prompts; there is no AI involved.
 */
const JournalTemplatePicker: React.FC<JournalTemplatePickerProps> = ({ onApply, disabled }) => {
  const [open, setOpen] = useState(false)

  return (
    <div>
      <div className="mb-1.5 flex items-center gap-1.5">
        <span className="text-sm font-medium text-gray-800">Templates</span>
        <InfoHint content="Start from a set of questions, then edit the answers in the editor below. Nothing is saved until you press Save." />
      </div>

      <div className="flex flex-wrap gap-2">
        {JOURNAL_TEMPLATES.map(t => (
          <button
            key={t.id}
            type="button"
            disabled={disabled}
            data-template={t.id}
            aria-label={`Use template: ${t.name}`}
            title={t.blurb}
            onClick={() => { onApply(renderTemplateText(t), t); setOpen(false) }}
            className="inline-flex items-center gap-1.5 rounded-md border border-line bg-elevated px-2.5 py-1.5 text-xs font-medium text-gray-600 transition-colors hover:border-gray-400 hover:text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 disabled:opacity-50"
          >
            <LayoutTemplate className="h-3.5 w-3.5" aria-hidden="true" />
            {t.name}
          </button>
        ))}
      </div>

      {/* The full question list, so the user can see what a template asks. */}
      {open && (
        <div className="mt-2 rounded-md border border-line bg-elevated p-2.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-medium text-gray-400">Template questions</p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close template details"
              className="rounded p-1 text-gray-500 hover:text-gray-900"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <ul className="mt-1.5 space-y-1">
            {JOURNAL_TEMPLATES.map(t => (
              <li key={t.id}>
                <p className="text-xs font-medium text-gray-400">{t.name}</p>
                <ul className="mt-0.5 ml-4 list-disc space-y-0.5">
                  {t.questions.map(q => (
                    <li key={q} className="text-[11px] leading-snug text-gray-500">{q}</li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen(o => !o)}
        aria-expanded={open}
        className="mt-2 text-[11px] text-gray-500 underline-offset-2 hover:text-gray-900 hover:underline"
      >
        {open ? 'Hide all template questions' : 'See what each template asks'}
      </button>
    </div>
  )
}

export default JournalTemplatePicker