// The add-to-calendar link (D85): littlelambnannies.com/cal?t=<token> serves one booking's .ics.
// The token is unguessable and maps to exactly one booking; nothing else is reachable through it.
import { describe, it, expect } from 'vitest'
import { calendarFile, newCalendarToken } from './calendarFile'
import type { DocReader } from '../email/recipients'

const TOKEN = 'abcdefghijklmnopqrstuvwxyz012345'
function reader(docs: Record<string, Record<string, unknown>>): DocReader {
  return { async get(col, id) { return docs[`${col}/${id}`] ?? null } }
}
const booking = {
  familyName: 'The Kims', nannyName: 'Maria', date: '2026-12-06',
  startTime: '15:00', endTime: '19:00', address: '12 Oak St', status: 'confirmed',
}

describe('calendarFile', () => {
  it('serves the booking as an add-to-calendar file', async () => {
    const res = await calendarFile(reader({ [`calendar_links/${TOKEN}`]: { bookingId: 'b1' }, 'bookings/b1': booking }), TOKEN)
    expect(res.status).toBe(200)
    expect(res.headers['Content-Type']).toBe('text/calendar; charset=utf-8')
    expect(res.headers['Content-Disposition']).toMatch(/\.ics"$/)
    expect(res.headers['Cache-Control']).toBe('private, no-store')
    expect(res.body).toContain('METHOD:PUBLISH')
    expect(res.body).toContain('DTSTART:20261206T150000')
    expect(res.body).toContain('UID:booking-b1@littlelambnannies.com')
  })

  it('404s an unknown or malformed token without touching bookings', async () => {
    const r = reader({ 'bookings/b1': booking })
    expect((await calendarFile(r, TOKEN)).status).toBe(404)
    expect((await calendarFile(r, '../bookings/b1')).status).toBe(404)
    expect((await calendarFile(r, '')).status).toBe(404)
  })

  it('404s when the booking is gone', async () => {
    expect((await calendarFile(reader({ [`calendar_links/${TOKEN}`]: { bookingId: 'b1' } }), TOKEN)).status).toBe(404)
  })

  it('says so when the booking was cancelled (410), instead of adding it', async () => {
    const res = await calendarFile(
      reader({ [`calendar_links/${TOKEN}`]: { bookingId: 'b1' }, 'bookings/b1': { ...booking, status: 'cancelled' } }),
      TOKEN,
    )
    expect(res.status).toBe(410)
    expect(res.body).toMatch(/cancelled/i)
  })
})

describe('newCalendarToken', () => {
  it('is long, URL-safe and different every time', () => {
    const a = newCalendarToken()
    const b = newCalendarToken()
    expect(a).toMatch(/^[A-Za-z0-9_-]{32}$/)
    expect(a).not.toBe(b)
  })
})
