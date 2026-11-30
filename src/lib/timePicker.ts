// Pure logic behind the Google-Calendar-style TimeSelect (2026-11-28/30). Values are the same
// "HH:MM" 24-hour strings the Booking model stores; this file only decides what the picker
// offers, how a typed time is understood, and how labels read. Grid math lives in time.ts.
import { SLOT_MINUTES, hhmmToMinutes, minutesToHHMM } from './time'

const LAST_SLOT = 24 * 60 - SLOT_MINUTES // 23:45 — the picker never wraps past midnight
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/

function isHHMM(v: string): boolean {
  return HHMM.test(v)
}

/** "13:00" → "1:00pm". Always shows minutes, Google-style. Empty/invalid → "". */
export function pickerLabel(hhmm: string): string {
  if (!isHHMM(hhmm)) return ''
  const mins = hhmmToMinutes(hhmm)
  const h24 = Math.floor(mins / 60)
  const m = mins % 60
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12
  return `${h12}:${String(m).padStart(2, '0')}${h24 < 12 ? 'am' : 'pm'}`
}

/** Minutes → "15 mins" / "1 hr" / "1.5 hrs" / "1 hr 15 mins" (Google Calendar's wording). */
export function durationLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} mins`
  const h = Math.floor(minutes / 60)
  const rem = minutes % 60
  if (rem === 0) return h === 1 ? '1 hr' : `${h} hrs`
  if (rem === 30) return `${h}.5 hrs`
  return `${h} ${h === 1 ? 'hr' : 'hrs'} ${rem} mins`
}

/**
 * The list a picker offers: every 15 minutes across the day. For an END picker pass `from`
 * (the start time) — the list then begins AT the start (0 mins) and only goes forward.
 */
export function timeOptions(opts: { from?: string } = {}): string[] {
  const out: string[] = []
  let first = 0
  if (opts.from && isHHMM(opts.from)) {
    const from = hhmmToMinutes(opts.from)
    out.push(opts.from)
    first = Math.ceil((from + 1) / SLOT_MINUTES) * SLOT_MINUTES
  }
  for (let m = first; m <= LAST_SLOT; m += SLOT_MINUTES) out.push(minutesToHHMM(m))
  return out
}

/**
 * Understand what someone typed: "2:30pm", "2:30 PM", "230p", "2pm", "14:30", "1430", "9".
 * Without am/pm the hour is read as 24-hour. Returns "HH:MM" or null for nonsense. An exact
 * typed minute is kept (not forced onto the 15-minute grid).
 */
export function parseTypedTime(typed: string): string | null {
  const m = typed.trim().toLowerCase().match(/^(\d{1,2})(?::?(\d{2}))?\s*(?:([ap])m?)?$/)
  if (!m) return null
  const hour = Number(m[1])
  const minute = m[2] === undefined ? 0 : Number(m[2])
  const meridiem = m[3]
  if (minute > 59) return null
  let h24: number
  if (meridiem) {
    if (hour < 1 || hour > 12) return null
    h24 = (hour % 12) + (meridiem === 'p' ? 12 : 0)
  } else {
    if (hour > 23) return null
    h24 = hour
  }
  return minutesToHHMM(h24 * 60 + minute)
}

/**
 * When the start moves, move the end with it so the booking keeps its length (Google
 * behaviour). Capped at 23:45 rather than wrapping past midnight. If there was no valid
 * forward range to keep, the end is left alone.
 */
export function shiftEndKeepingDuration(oldStart: string, oldEnd: string, newStart: string): string {
  if (!isHHMM(oldStart) || !isHHMM(oldEnd) || !isHHMM(newStart)) return oldEnd
  const duration = hhmmToMinutes(oldEnd) - hhmmToMinutes(oldStart)
  if (duration <= 0) return oldEnd
  return minutesToHHMM(Math.min(hhmmToMinutes(newStart) + duration, LAST_SLOT))
}
