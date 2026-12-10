/**
 * Pure helpers behind `JournalEditor.insertText` so append-only behaviour can
 * be verified by automated tests without a DOM.
 */

const escapeHtml = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** Convert a transcript into paragraph HTML. Blank lines become paragraph breaks. */
export const transcriptToParagraphHtml = (text: string): string => {
  const clean = (text || '').trim()
  if (!clean) return ''
  return clean
    .split(/\n{2,}/)
    .map(paragraph => paragraph.trim())
    .filter(Boolean)
    .map(paragraph => `<p>${paragraph.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>')}</p>`)
    .join('')
}

/** Existing content is kept; new paragraphs are appended after a blank line. */
export const appendParagraphHtml = (existingHtml: string, paragraphsHtml: string): string =>
  `${existingHtml}${paragraphsHtml}`

/** HTML fragment used with `execCommand('insertHTML')` when focus is inside the editor. */
export const caretAppendHtml = (paragraphsHtml: string): string => `<br><br>${paragraphsHtml}`

export const escapeJournalHtml = escapeHtml
