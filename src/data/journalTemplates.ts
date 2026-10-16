/**
 * Journal templates (Phase 2 §3).
 *
 * A template is just a set of questions rendered into the content editor. It
 * never saves anything — the user edits the result before saving, exactly like
 * anything else they type.
 *
 * There is no AI here: these are fixed, human-written prompts.
 */

export interface JournalTemplate {
  id: string
  name: string
  /** One line explaining when to use it. */
  blurb: string
  questions: string[]
}

export const JOURNAL_TEMPLATES: JournalTemplate[] = [
  {
    id: 'daily-review',
    name: 'Daily Trading Review',
    blurb: 'Close out the session and carry one lesson forward.',
    questions: [
      'What did I do well today?',
      'What did I do poorly today?',
      'What did I learn?',
      'What will I do differently next session?',
    ],
  },
  {
    id: 'pre-market-plan',
    name: 'Pre-Market Plan',
    blurb: 'Write the plan before you enter a position.',
    questions: [
      'What is my market bias?',
      'What setups am I looking for?',
      'What would invalidate my idea?',
      'What are my key levels?',
      'What is my risk plan?',
    ],
  },
  {
    id: 'post-trade-review',
    name: 'Post-Trade Review',
    blurb: 'Review one trade in detail.',
    questions: [
      'Why did I take this trade?',
      'Did the trade follow my plan?',
      'What did I do well?',
      'What could I improve?',
      'How did I feel during the trade?',
    ],
  },
  {
    id: 'trading-psychology',
    name: 'Trading Psychology',
    blurb: 'Name the emotions, then decide what to do about them.',
    questions: [
      'How was my emotional state?',
      'Did I follow my rules?',
      'Did I feel fear, greed, impatience, or hesitation?',
      'What triggered the emotion?',
      'How can I handle it better next time?',
    ],
  },
]

/**
 * Render a template as plain text lines for the editor.
 *
 * Plain text on purpose: the editor inserts text as typed, so markup would
 * appear literally. The user edits the result like anything else they write.
 */
export const renderTemplateText = (template: JournalTemplate): string =>
  template.questions.join('\n\n')
