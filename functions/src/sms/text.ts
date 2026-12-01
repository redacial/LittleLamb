// Booking confirmation texts (D85). Pure: what to send, to whom. Sending is ./twilio.ts.
//
// Consent: a text only goes to someone whose users/{uid}.smsOptIn is true (TCPA + carrier A2P
// rules), and every message ends with the STOP line. Families keep their phone on
// families/{uid}.phone; sitters on users/{uid}.phone.

import type { NotificationEvent, BookingNotificationBase } from '../shared/notifications-events'
import type { DocReader } from '../email/recipients'
import type { Audience } from '../email/templates'
import { formatDateShort, formatTimeRange } from '../shared/bookingFormat'

/** Keep within two SMS segments' worth of text. */
export const SMS_MAX = 320
const STOP = 'Reply STOP to opt out.'

/** Free-text US phone → E.164 "+1XXXXXXXXXX", or null if it isn't a usable US number. */
export function normalizeUSPhone(raw: string): string | null {
  const trimmed = (raw ?? '').trim()
  if (trimmed.startsWith('+') && !trimmed.replace(/\s/g, '').startsWith('+1')) return null
  let digits = trimmed.replace(/\D/g, '')
  if (digits.length === 11 && digits.startsWith('1')) digits = digits.slice(1)
  if (digits.length !== 10) return null
  // NANP: area code and exchange can't start with 0 or 1.
  if (/^[01]/.test(digits) || /^[01]/.test(digits.slice(3))) return null
  return `+1${digits}`
}

/** Texts are for confirmations only — "a booking was made". */
export function isTextableEvent(event: NotificationEvent): event is NotificationEvent & BookingNotificationBase {
  switch (event.type) {
    case 'booking_auto_confirmed':
    case 'open_booking_picked_up':
    case 'booking_request_accepted':
      return true
    case 'same_day_booking_outcome':
      return event.outcome === 'confirmed'
    default:
      return false
  }
}

function headline(event: NotificationEvent & BookingNotificationBase, audience: Audience): string {
  if (audience === 'nanny') return `You’re watching ${event.familyName}`
  const sitter = event.nannyName ?? 'your sitter'
  return event.type === 'open_booking_picked_up' ? `${sitter} picked up your booking` : `You’re booked with ${sitter}`
}

/** One concise message: who, when, where, and a one-tap add-to-calendar link. */
export function smsBody(event: NotificationEvent & BookingNotificationBase, audience: Audience, calendarUrl: string): string {
  const when = `${formatDateShort(event.date)}, ${formatTimeRange(event.startTime, event.endTime)}`
  const head = `Little Lamb: ${headline(event, audience)}. ${when}`
  const tail = `. Add to calendar: ${calendarUrl} ${STOP}`
  const room = SMS_MAX - head.length - tail.length - ' at '.length
  let address = event.address?.trim() ?? ''
  if (address.length > room) address = room > 1 ? `${address.slice(0, room - 1)}…` : ''
  return address ? `${head} at ${address}${tail}` : `${head}${tail}`
}

export interface TextRecipients {
  family: string | null
  nanny: string | null
}

/** Phone numbers to text, per audience — null unless opted in with a usable number. */
export async function resolveTextRecipients(reader: DocReader, event: NotificationEvent): Promise<TextRecipients> {
  const out: TextRecipients = { family: null, nanny: null }
  if (!isTextableEvent(event)) return out

  if (event.to === 'family' || event.to === 'family+nanny') {
    const user = await reader.get('users', event.familyId)
    if (user?.smsOptIn === true) {
      const fam = await reader.get('families', event.familyId)
      const raw = typeof fam?.phone === 'string' ? fam.phone : typeof user.phone === 'string' ? user.phone : ''
      out.family = normalizeUSPhone(raw)
    }
  }
  if ((event.to === 'nanny' || event.to === 'family+nanny') && event.nannyId) {
    const user = await reader.get('users', event.nannyId)
    if (user?.smsOptIn === true && typeof user.phone === 'string') {
      out.nanny = normalizeUSPhone(user.phone)
    }
  }
  return out
}
