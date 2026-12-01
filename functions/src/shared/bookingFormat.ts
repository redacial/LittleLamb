// Human-readable booking dates and times for emails and texts. Pure, no Firebase.
// Bookings store "YYYY-MM-DD" + "HH:MM" wall-clock Pacific time; these only reformat them.
// durationLabel mirrors the client's src/lib/timePicker.ts (functions can't import client code).

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function parts(date: string) {
  const [y, m, d] = date.split('-').map(Number)
  // UTC so the weekday never shifts with the server's timezone — it's a calendar date, not an instant.
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
  return { y, m, d, dow }
}

/** "2026-12-06" → "Saturday, Dec 6" */
export function formatDateLong(date: string): string {
  const { m, d, dow } = parts(date)
  return `${DAYS[dow]}, ${MONTHS[m - 1]} ${d}`
}

/** "2026-12-06" → "Sat Dec 6" (for texts) */
export function formatDateShort(date: string): string {
  const { m, d, dow } = parts(date)
  return `${DAYS[dow].slice(0, 3)} ${MONTHS[m - 1]} ${d}`
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

function clock(hhmm: string): { text: string; meridiem: 'am' | 'pm' } {
  const mins = toMinutes(hhmm)
  const h24 = Math.floor(mins / 60)
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  return { text: `${h12}:${String(mins % 60).padStart(2, '0')}`, meridiem: h24 < 12 ? 'am' : 'pm' }
}

/** "15:00","19:00" → "3:00 – 7:00pm"; "09:00","12:30" → "9:00am – 12:30pm" */
export function formatTimeRange(start: string, end: string): string {
  const a = clock(start)
  const b = clock(end)
  return a.meridiem === b.meridiem
    ? `${a.text} – ${b.text}${b.meridiem}`
    : `${a.text}${a.meridiem} – ${b.text}${b.meridiem}`
}

export function minutesBetween(start: string, end: string): number {
  return toMinutes(end) - toMinutes(start)
}

/** 240 → "4 hrs", 90 → "1.5 hrs", 75 → "1 hr 15 mins" */
export function durationLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} mins`
  const h = Math.floor(minutes / 60)
  const rem = minutes % 60
  if (rem === 0) return h === 1 ? '1 hr' : `${h} hrs`
  if (rem === 30) return `${h}.5 hrs`
  return `${h} ${h === 1 ? 'hr' : 'hrs'} ${rem} mins`
}
