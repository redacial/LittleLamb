// Core of the add-to-calendar link (D85). Pure over a DocReader so it's unit-tested; the HTTPS
// wrapper is ./bookingCalendar.ts, reached at littlelambnannies.com/cal?t=<token> via a hosting
// rewrite. calendar_links/{token} → { bookingId } is written server-side only (rules deny clients).

import { randomBytes } from 'node:crypto'
import type { DocReader } from '../email/recipients'
import { buildICalEvent } from '../shared/ical'

const TOKEN_RE = /^[A-Za-z0-9_-]{32}$/

/** 24 random bytes → 32 URL-safe chars (192 bits): unguessable, fine in a URL or a text. */
export function newCalendarToken(): string {
  return randomBytes(24).toString('base64url')
}

export interface CalendarFileResponse {
  status: number
  headers: Record<string, string>
  body: string
}

const TEXT = { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'private, no-store' }

export async function calendarFile(reader: DocReader, token: string): Promise<CalendarFileResponse> {
  const notFound = { status: 404, headers: TEXT, body: 'This calendar link isn’t valid.' }
  if (!TOKEN_RE.test(token ?? '')) return notFound

  const link = await reader.get('calendar_links', token)
  const bookingId = typeof link?.bookingId === 'string' ? link.bookingId : null
  if (!bookingId) return notFound

  const b = await reader.get('bookings', bookingId)
  if (!b) return notFound
  if (b.status === 'cancelled') {
    return { status: 410, headers: TEXT, body: 'This booking was cancelled, so there’s nothing to add.' }
  }

  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  const ics = buildICalEvent(
    {
      bookingId,
      familyName: str(b.familyName),
      nannyName: typeof b.nannyName === 'string' ? b.nannyName : null,
      date: str(b.date),
      startTime: str(b.startTime),
      endTime: str(b.endTime),
      address: str(b.address),
    },
    { method: 'PUBLISH', nowISO: new Date().toISOString() },
  )
  return {
    status: 200,
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': 'attachment; filename="little-lamb-booking.ics"',
      'Cache-Control': 'private, no-store',
    },
    body: ics,
  }
}
