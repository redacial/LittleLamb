// "Add to calendar" links for booking emails and texts. Pure, no Firebase.
//
// Google and Outlook take a URL that opens a pre-filled event. Apple Calendar (and anything else)
// takes an .ics file, which we serve from the bookingCalendar function (see
// ../calendar/bookingCalendar.ts); that link is built by the caller since it needs a token.
// Bookings are wall-clock Pacific time.

export const BOOKING_TZ = 'America/Los_Angeles'

export interface CalendarEventInput {
  title: string
  date: string // "YYYY-MM-DD"
  startTime: string // "HH:MM"
  endTime: string // "HH:MM"
  location: string
  details: string
}

function q(params: Record<string, string>): string {
  return Object.entries(params)
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&')
}

/** UTC offset ("-08:00" / "-07:00") of Pacific wall-clock `date time`, DST-aware. */
export function pacificOffset(date: string, time: string): string {
  const [y, mo, d] = date.split('-').map(Number)
  const [h, mi] = time.split(':').map(Number)
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: BOOKING_TZ, timeZoneName: 'longOffset' })
  const offsetAt = (ms: number) => {
    const name = fmt.formatToParts(new Date(ms)).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT-08:00'
    return name.replace('GMT', '') || '+00:00'
  }
  // Guess standard time, then re-check at the corrected instant (handles the DST boundary).
  const wall = Date.UTC(y, mo - 1, d, h, mi)
  let offset = offsetAt(wall + 8 * 3600_000)
  const hours = Number(offset.slice(0, 3))
  offset = offsetAt(wall - hours * 3600_000)
  return offset
}

function compact(date: string, time: string): string {
  return `${date.replace(/-/g, '')}T${time.replace(':', '')}00`
}

export function googleCalendarUrl(ev: CalendarEventInput): string {
  return (
    'https://calendar.google.com/calendar/render?' +
    q({
      action: 'TEMPLATE',
      text: ev.title,
      dates: `${compact(ev.date, ev.startTime)}/${compact(ev.date, ev.endTime)}`,
      ctz: BOOKING_TZ,
      location: ev.location,
      details: ev.details,
    })
  )
}

export function outlookCalendarUrl(ev: CalendarEventInput): string {
  const iso = (t: string) => `${ev.date}T${t}:00${pacificOffset(ev.date, t)}`
  return (
    'https://outlook.live.com/calendar/0/deeplink/compose?' +
    q({
      path: '/calendar/action/compose',
      rru: 'addevent',
      subject: ev.title,
      startdt: iso(ev.startTime),
      enddt: iso(ev.endTime),
      location: ev.location,
      body: ev.details,
    })
  )
}
