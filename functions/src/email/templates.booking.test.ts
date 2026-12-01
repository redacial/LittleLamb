// The newsletter-style booking emails (D85, 2026-11-30). David: "concise, easy to read, take
// after a newsletter", with the important details and a one-tap add-to-calendar for whatever
// calendar they use. Each party gets copy written for them.
import { describe, it, expect } from 'vitest'
import { renderEmail } from './templates'
import type { NotificationEvent } from '../shared/notifications-events'

const base = {
  bookingId: 'b1',
  familyId: 'f1',
  familyName: 'The Kims',
  nannyId: 'n1',
  nannyName: 'Maria',
  date: '2026-12-06',
  startTime: '15:00',
  endTime: '19:00',
  address: '12 Oak St, Santa Barbara',
}
const confirmed: NotificationEvent = { type: 'booking_auto_confirmed', to: 'family+nanny', ...base }
const ICS_URL = 'https://us-central1-x.cloudfunctions.net/bookingCalendar?t=tok123'

function hrefs(html: string): string[] {
  return [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, '&'))
}

describe('booking confirmation — family copy', () => {
  const r = renderEmail(confirmed, { audience: 'family', calendarFileUrl: ICS_URL })

  it('leads with who is coming and when', () => {
    expect(r.subject).toBe('Booked: Maria · Sun Dec 6')
    expect(r.html).toContain('You’re booked with Maria')
  })

  it('shows the details as a scannable ticket', () => {
    expect(r.html).toContain('Sunday, Dec 6')
    expect(r.html).toContain('3:00 – 7:00pm')
    expect(r.html).toContain('4 hrs')
    expect(r.html).toContain('12 Oak St, Santa Barbara')
    expect(r.html).toMatch(/Sitter[\s\S]*Maria/)
  })

  it('offers add-to-calendar for Google, Outlook, and Apple/any calendar', () => {
    const links = hrefs(r.html)
    expect(links.some((h) => h.startsWith('https://calendar.google.com/calendar/render?action=TEMPLATE'))).toBe(true)
    expect(links.some((h) => h.startsWith('https://outlook.live.com/calendar/0/deeplink/compose'))).toBe(true)
    expect(links).toContain(ICS_URL)
    expect(r.html).toMatch(/>\s*Google\s*</)
    expect(r.html).toMatch(/>\s*Outlook\s*</)
    expect(r.html).toMatch(/>\s*Apple \/ other\s*</)
  })

  it('links the family to their bookings page', () => {
    expect(hrefs(r.html)).toContain('https://littlelambnannies.com/family/bookings')
  })

  it('has a plain-text version with the same essentials', () => {
    expect(r.text).toContain('You’re booked with Maria')
    expect(r.text).toContain('Sunday, Dec 6')
    expect(r.text).toContain('3:00 – 7:00pm')
    expect(r.text).toContain('12 Oak St, Santa Barbara')
    expect(r.text).toContain(ICS_URL)
  })

  it('still attaches the .ics invite as a fallback', () => {
    expect(r.ical?.method).toBe('REQUEST')
  })
})

describe('booking confirmation — sitter copy', () => {
  const r = renderEmail(confirmed, { audience: 'nanny', calendarFileUrl: ICS_URL })

  it('is written for the sitter, naming the family', () => {
    expect(r.subject).toBe('New booking: The Kims · Sun Dec 6')
    expect(r.html).toContain('You’re watching The Kims')
    expect(r.html).toMatch(/Family[\s\S]*The Kims/)
    expect(r.html).not.toContain('You’re booked with')
  })

  it('links the sitter to their own bookings page', () => {
    expect(hrefs(r.html)).toContain('https://littlelambnannies.com/nanny/bookings')
  })
})

describe('a sitter claiming a job-board post', () => {
  const picked: NotificationEvent = { type: 'open_booking_picked_up', to: 'family+nanny', ...base }

  it('tells the family who picked it up', () => {
    const r = renderEmail(picked, { audience: 'family', calendarFileUrl: ICS_URL })
    expect(r.html).toContain('Maria picked up your booking')
    expect(hrefs(r.html)).toContain(ICS_URL)
  })

  it('confirms to the sitter that it is theirs', () => {
    const r = renderEmail(picked, { audience: 'nanny', calendarFileUrl: ICS_URL })
    expect(r.html).toContain('You’re watching The Kims')
  })
})

describe('cancellations', () => {
  const cancelled: NotificationEvent = { type: 'booking_cancelled_by_family', to: 'nanny', ...base }
  const r = renderEmail(cancelled, { audience: 'nanny' })

  it('offers no add-to-calendar buttons', () => {
    expect(hrefs(r.html).some((h) => h.includes('calendar.google.com'))).toBe(false)
    expect(r.html).not.toMatch(/>\s*Apple \/ other\s*</)
  })

  it('still shows the details and a cancel invite', () => {
    expect(r.html).toContain('Sunday, Dec 6')
    expect(r.ical?.method).toBe('CANCEL')
  })
})

describe('without a hosted calendar file', () => {
  it('drops the Apple button and points to the attached invite instead', () => {
    const r = renderEmail(confirmed, { audience: 'family' })
    expect(r.html).not.toMatch(/>\s*Apple \/ other\s*</)
    expect(r.html).toMatch(/attached invite/i)
  })
})

describe('safety', () => {
  it('escapes user-entered text everywhere it appears', () => {
    const evil: NotificationEvent = {
      ...confirmed,
      familyName: 'The <b>Kims</b>',
      address: '1 "Main" <St>',
    } as NotificationEvent
    const r = renderEmail(evil, { audience: 'nanny', calendarFileUrl: ICS_URL })
    expect(r.html).not.toContain('<b>Kims</b>')
    expect(r.html).not.toContain('<St>')
  })

  it('handles a booking with no sitter named yet', () => {
    const r = renderEmail({ ...confirmed, nannyName: null } as NotificationEvent, { audience: 'family' })
    expect(r.html).toContain('your sitter')
  })
})
