// Booking confirmation texts (D85). Same essentials as the email, in one short message, with
// one link that adds the booking to whatever calendar the phone uses. Texts only go to people who
// opted in (TCPA / carrier rules), and every text carries the STOP line.
import { describe, it, expect } from 'vitest'
import { normalizeUSPhone, smsBody, isTextableEvent, resolveTextRecipients } from './text'
import type { NotificationEvent } from '../shared/notifications-events'
import type { DocReader } from '../email/recipients'

const base = {
  bookingId: 'b1', familyId: 'f1', familyName: 'The Kims', nannyId: 'n1', nannyName: 'Maria',
  date: '2026-12-06', startTime: '15:00', endTime: '19:00', address: '12 Oak St, Santa Barbara',
}
const confirmed: NotificationEvent = { type: 'booking_auto_confirmed', to: 'family+nanny', ...base }
const LINK = 'https://us-central1-x.cloudfunctions.net/bookingCalendar?t=tok123'

function fakeReader(docs: Record<string, Record<string, unknown>>): DocReader {
  return { async get(col, id) { return docs[`${col}/${id}`] ?? null } }
}

describe('normalizeUSPhone', () => {
  it.each([
    ['(805) 444-5456', '+18054445456'],
    ['805.444.5456', '+18054445456'],
    ['8054445456', '+18054445456'],
    ['18057052867', '+18057052867'],
    ['+1 805 705 2867', '+18057052867'],
  ])('%s → %s', (raw, want) => {
    expect(normalizeUSPhone(raw)).toBe(want)
  })

  it.each(['', '12345', 'call me', '+44 20 7946 0958', '28054445456'])('rejects %j', (raw) => {
    expect(normalizeUSPhone(raw)).toBeNull()
  })
})

describe('smsBody', () => {
  it('gives the family who, when, where, and a calendar link', () => {
    const body = smsBody(confirmed, 'family', LINK)
    expect(body).toBe(
      'Little Lamb: You’re booked with Maria. Sun Dec 6, 3:00 – 7:00pm at 12 Oak St, Santa Barbara. ' +
        `Add to calendar: ${LINK} Reply STOP to opt out.`,
    )
  })

  it('names the family for the sitter', () => {
    expect(smsBody(confirmed, 'nanny', LINK)).toMatch(/^Little Lamb: You’re watching The Kims\. Sun Dec 6/)
  })

  it('stays short even with a very long address', () => {
    const long = { ...confirmed, address: 'x'.repeat(400) } as NotificationEvent
    const body = smsBody(long, 'family', LINK)
    expect(body.length).toBeLessThanOrEqual(320)
    expect(body).toContain(LINK)
    expect(body.endsWith('Reply STOP to opt out.')).toBe(true)
  })
})

describe('isTextableEvent', () => {
  it('texts confirmations only', () => {
    expect(isTextableEvent(confirmed)).toBe(true)
    expect(isTextableEvent({ type: 'open_booking_picked_up', to: 'family+nanny', ...base })).toBe(true)
    expect(isTextableEvent({ type: 'same_day_booking_outcome', to: 'family', outcome: 'confirmed', ...base })).toBe(true)
    expect(isTextableEvent({ type: 'same_day_booking_outcome', to: 'family', outcome: 'pending', ...base })).toBe(false)
    expect(isTextableEvent({ type: 'booking_cancelled_by_family', to: 'nanny', ...base })).toBe(false)
    expect(isTextableEvent({ type: 'application_approved', to: 'nanny', userId: 'u', fullName: 'A' })).toBe(false)
  })
})

describe('resolveTextRecipients', () => {
  it('texts only people who opted in, at a valid number', async () => {
    const reader = fakeReader({
      'users/f1': { smsOptIn: true },
      'families/f1': { phone: '(805) 444-5456' },
      'users/n1': { smsOptIn: true, phone: '805-705-2867' },
    })
    expect(await resolveTextRecipients(reader, confirmed)).toEqual({ family: '+18054445456', nanny: '+18057052867' })
  })

  it('skips anyone who has not opted in, or whose number is unusable', async () => {
    const reader = fakeReader({
      'users/f1': { smsOptIn: false },
      'families/f1': { phone: '(805) 444-5456' },
      'users/n1': { smsOptIn: true, phone: 'n/a' },
    })
    expect(await resolveTextRecipients(reader, confirmed)).toEqual({ family: null, nanny: null })
  })

  it('respects who the event is for', async () => {
    const reader = fakeReader({
      'users/f1': { smsOptIn: true },
      'families/f1': { phone: '8054445456' },
      'users/n1': { smsOptIn: true, phone: '8057052867' },
    })
    const sameDay: NotificationEvent = { type: 'same_day_booking_outcome', to: 'family', outcome: 'confirmed', ...base }
    expect(await resolveTextRecipients(reader, sameDay)).toEqual({ family: '+18054445456', nanny: null })
  })
})
