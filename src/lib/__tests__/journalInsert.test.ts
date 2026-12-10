import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  appendParagraphHtml, caretAppendHtml, transcriptToParagraphHtml,
} from '../journalInsert'
import { createInsertGuard } from '../voiceInsertGuard'

describe('append-only journal insertion', () => {
  it('turns blank lines into paragraphs and single newlines into line breaks', () => {
    assert.equal(
      transcriptToParagraphHtml('First line\nsecond line\n\nSecond paragraph'),
      '<p>First line<br>second line</p><p>Second paragraph</p>',
    )
  })

  it('escapes HTML from a transcript', () => {
    assert.equal(transcriptToParagraphHtml('<b>x</b> & y'), '<p>&lt;b&gt;x&lt;/b&gt; &amp; y</p>')
  })

  it('appends after existing content instead of replacing it', () => {
    const existing = '<p>My typed notes</p>'
    const added = transcriptToParagraphHtml('Voice note one.')
    const result = appendParagraphHtml(existing, added)
    assert.equal(result, '<p>My typed notes</p><p>Voice note one.</p>')
    assert.ok(result.startsWith(existing))
  })

  it('supports multiple recordings in one entry', () => {
    let html = '<p>Typed</p>'
    html = appendParagraphHtml(html, transcriptToParagraphHtml('Note one.'))
    html = appendParagraphHtml(html, transcriptToParagraphHtml('Note two.'))
    assert.equal(html, '<p>Typed</p><p>Note one.</p><p>Note two.</p>')
  })

  it('builds the caret-append fragment with a blank line', () => {
    assert.equal(caretAppendHtml('<p>Note</p>'), '<br><br><p>Note</p>')
  })

  it('inserts a refined transcript with paragraphs after existing content', () => {
    const refined = 'Yesterday, I took two losing trades on CADJPY and USDJPY.\n\nThese pairs were correlated.'
    const html = appendParagraphHtml('<p>My typed notes</p>', transcriptToParagraphHtml(refined))
    assert.ok(html.includes('<p>My typed notes</p><p>Yesterday, I took two losing trades on CADJPY and USDJPY.</p>'))
    assert.ok(html.includes('<p>These pairs were correlated.</p>'))
    assert.ok(!html.includes('usdt'))
  })
})

describe('duplicate insertion prevention', () => {
  it('allows exactly one insertion per recording', () => {
    const guard = createInsertGuard()
    assert.equal(guard.canInsert(), true)
    assert.equal(guard.markInserted(), true)
    assert.equal(guard.canInsert(), false)
    assert.equal(guard.markInserted(), false)
  })

  it('resets for a new recording', () => {
    const guard = createInsertGuard()
    guard.markInserted()
    guard.reset()
    assert.equal(guard.canInsert(), true)
  })
})
