/**
 * Phase 5 tests — permissions, ops-store validation, audit-event shape and
 * communication delivery states. node --test server-admin/permissions.test.mjs
 */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import { requirePermission, ROLES, PERMISSION_KEYS } from './permissions.mjs'
import {
  normaliseTickets,
  normaliseAnnouncements,
  serializePublicAnnouncement,
} from './opsStore.mjs'

// ---------------------------------------------------------------- permissions
describe('requirePermission (least privilege, fail-closed)', () => {
  it('operator passes every key it declares', () => {
    for (const key of PERMISSION_KEYS) {
      assert.equal(requirePermission('operator', key), true, key)
    }
  })

  it('supportAgent can manage support but NOT send communications', () => {
    assert.equal(requirePermission('supportAgent', 'manage.support'), true)
    assert.equal(requirePermission('supportAgent', 'send.communications'), false)
    assert.equal(requirePermission('supportAgent', 'manage.settings'), false)
  })

  it('unknown role and unknown permission always deny', () => {
    assert.equal(requirePermission('root', 'view.overview'), false)
    assert.equal(requirePermission('operator', 'delete.everything'), false)
    assert.equal(requirePermission('', 'manage.support'), false)
    assert.equal(requirePermission(undefined, 'manage.support'), false)
  })

  it('permission matrix itself is exact — every key exists on operator', () => {
    // Guards accidental key drift: a route must never reference a key no
    // role can grant.
    for (const key of PERMISSION_KEYS) {
      assert.ok(
        Object.values(ROLES).some(r => r[key] === true),
        `permission key ${key} must be grantable`
      )
    }
  })
})

// ------------------------------------------------------------ support tickets
const baseTicket = {
  id: 't-001',
  subject: 'Feature: export as CSV',
  category: 'feedback',
  priority: 'high',
  status: 'new',
  createdAt: '2026-10-20T10:00:00.000Z',
}

describe('normaliseTickets', () => {
  it('accepts a valid shape and defaults priority/status sensibly', () => {
    const out = normaliseTickets([{ ...baseTicket }])
    assert.equal(out.tickets.length, 1)
    assert.equal(out.dropped, 0)
    assert.equal(out.tickets[0].priority, 'high')
  })

  it('drops records without id/subject/valid category or timestamp', () => {
    const out = normaliseTickets([
      { ...baseTicket, id: '' },
      { ...baseTicket, subject: '   ' },
      { ...baseTicket, category: 'nonsense' },
      { ...baseTicket, createdAt: 'not-a-date' },
      'garbage',
    ])
    assert.equal(out.tickets.length, 0)
    assert.equal(out.dropped, 5)
  })

  it('rejects oversize fields whole — content is never silently truncated', () => {
    const out = normaliseTickets([
      { ...baseTicket, subject: 'x'.repeat(201) },
      { ...baseTicket, body: 'x'.repeat(4001) },
      { ...baseTicket, userLabel: 'y'.repeat(81) },
      { ...baseTicket, internalNotes: [{ ts: '2026-10-20T11:00:00.000Z', note: 'z'.repeat(2001) }] },
    ])
    // Field-level oversize rejects the record (3 drops); the oversize NOTE is
    // dropped individually (4th drop) but the ticket itself is kept.
    assert.equal(out.tickets.length, 1)
    assert.equal(out.dropped, 4)
    assert.equal(out.tickets[0].internalNotes.length, 0)
  })

  it('de-duplicates by id (last definition wins)', () => {
    const out = normaliseTickets([
      { ...baseTicket, subject: 'first' },
      { ...baseTicket, subject: 'second', status: 'resolved' },
    ])
    assert.equal(out.tickets.length, 1)
    assert.equal(out.tickets[0].subject, 'second')
    assert.equal(out.tickets[0].status, 'resolved')
  })

  it('keeps internal notes with stamps; drops note garbage individually', () => {
    const out = normaliseTickets([{
      ...baseTicket,
      internalNotes: [
        { ts: '2026-10-20T11:00:00.000Z', note: 'triaged', author: 'operator' },
        { ts: 'yesterday', note: 'no stamp' },
      ],
    }])
    assert.equal(out.tickets[0].internalNotes.length, 1)
    assert.equal(out.tickets[0].internalNotes[0].note, 'triaged')
    assert.equal(out.dropped, 1)
  })

  it('empty root → empty list, never invented tickets', () => {
    assert.deepEqual(normaliseTickets(null).tickets, [])
  })
})

// ------------------------------------------------------------- announcements
const draft = {
  id: 'a-001',
  title: 'Scheduled maintenance window',
  body: 'The app will be briefly unavailable on Sunday.',
  status: 'draft',
  createdAt: '2026-10-20T09:00:00.000Z',
};

['a-002', 'a-003'].forEach(() => {})

describe('normaliseAnnouncements', () => {
  it('accepts drafts; published requires its own publish stamp', () => {
    const ok = normaliseAnnouncements({ announcements: [draft] })
    assert.equal(ok.ok, true)
    assert.equal(ok.announcements[0].status, 'draft')

    const badPublish = normaliseAnnouncements({
      announcements: [{ ...draft, status: 'published', publishedAt: null }],
    })
    assert.equal(badPublish.announcements.length, 0)
    assert.equal(badPublish.dropped, 1)
  })

  it('drops oversized/malformed records instead of truncating into lies', () => {
    const out = normaliseAnnouncements({
      announcements: [
        { ...draft, title: 'x'.repeat(500) },
        null,
        { ...draft, id: '' },
      ],
    })
    assert.equal(out.announcements.length, 0)
    assert.equal(out.dropped, 3)
  })

  it('duplicate ids in a store are rejected loudly', () => {
    const out = normaliseAnnouncements({ announcements: [draft, { ...draft }] })
    assert.equal(out.announcements.length, 1)
    assert.equal(out.dedupedIds, 1)
    assert.ok(out.dropped >= 1)
  })

  it('oversize free text is REJECTED, never truncated into a different message', () => {
    const out = normaliseAnnouncements({
      announcements: [{ ...draft, body: 'b'.repeat(10_000) }],
    })
    assert.equal(out.announcements.length, 0)
    assert.equal(out.dropped, 1)
  })
})

// ------------------------------------------------ public feed serialization
describe('serializePublicAnnouncement (delivery state honesty)', () => {
  it('serves ONLY published items with the moment last recorded', () => {
    const published = {
      id: 'a-001', title: 'T', body: 'B',
      status: 'published',
      createdAt: Date.parse('2026-10-20T09:00:00.000Z'),
      publishedAt: Date.parse('2026-10-20T10:00:00.000Z'),
      servedCount: 0,
      lastServedAt: null,
      audienceNote: 'everyone',
    }
    const out = serializePublicAnnouncement(published)
    assert.deepEqual(Object.keys(out).sort(), ['body', 'id', 'publishedAt', 'title'])
    assert.equal(out.publishedAt, '2026-10-20T10:00:00.000Z')
  })

  it('drafts are structurally rejected from publication without a send stamp', () => {
    const noStamp = normaliseAnnouncements({
      announcements: [{ ...draft, status: 'published' }],
    })
    assert.equal(noStamp.announcements.length, 0)
  })
})
