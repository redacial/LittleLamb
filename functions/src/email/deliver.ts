// Delivery orchestration for one mail doc (D85). Pure with injected deps — onMailCreated (send.ts)
// supplies Firestore, Resend, Twilio and the calendar-link writer; the tests supply fakes.
//
//  1. Confirmations get a hosted add-to-calendar link (one per event, shared by both sides).
//  2. Each audience (family / sitter) gets its own email, idempotency-keyed `${mailId}-${audience}`.
//  3. Opted-in people get a text — after the emails, and a text failure never fails the email.

import type { NotificationEvent } from '../shared/notifications-events'
import type { OutboundEmail } from './resend'
import { resolveRecipientsByAudience, type DocReader } from './recipients'
import { renderEmail, type Audience } from './templates'
import { isTextableEvent, resolveTextRecipients, smsBody } from '../sms/text'

export interface DeliverDeps {
  reader: DocReader
  sendEmail: (msg: OutboundEmail) => Promise<void>
  sendSms: (msg: { to: string; body: string }) => Promise<void>
  /** Mint an unguessable link that serves this booking's .ics. */
  createCalendarLink: (bookingId: string) => Promise<string>
  smsEnabled: boolean
}

export type SmsOutcome = 'sent' | 'skipped:disabled' | 'skipped:no_consent' | 'skipped:no_link' | `error:${string}`

export interface DeliverResult {
  recipients: string[]
  sms: Partial<Record<Audience, SmsOutcome>>
}

const AUDIENCES: Audience[] = ['family', 'nanny']

export async function deliver(mailId: string, event: NotificationEvent, deps: DeliverDeps): Promise<DeliverResult> {
  const groups = await resolveRecipientsByAudience(deps.reader, event)
  const recipients = [...groups.family, ...groups.nanny]
  if (recipients.length === 0) return { recipients, sms: {} }

  const confirmation = isTextableEvent(event)
  let calendarFileUrl: string | undefined
  if (confirmation) {
    try {
      calendarFileUrl = await deps.createCalendarLink(event.bookingId)
    } catch {
      calendarFileUrl = undefined // email falls back to "open the attached invite"
    }
  }

  for (const audience of AUDIENCES) {
    const to = groups[audience]
    if (to.length === 0) continue
    const r = renderEmail(event, { audience, calendarFileUrl })
    await deps.sendEmail({
      to,
      subject: r.subject,
      html: r.html,
      text: r.text,
      ical: r.ical ? { filename: 'invite.ics', content: r.ical.content, method: r.ical.method } : undefined,
      idempotencyKey: `${mailId}-${audience}`,
    })
  }

  const sms: DeliverResult['sms'] = {}
  if (confirmation) {
    const audiences = AUDIENCES.filter((a) => event.to === 'family+nanny' || event.to === a)
    if (!deps.smsEnabled) {
      audiences.forEach((a) => (sms[a] = 'skipped:disabled'))
    } else {
      const phones = await resolveTextRecipients(deps.reader, event)
      for (const a of audiences) {
        const phone = phones[a]
        if (!phone) sms[a] = 'skipped:no_consent'
        else if (!calendarFileUrl) sms[a] = 'skipped:no_link'
        else {
          try {
            await deps.sendSms({ to: phone, body: smsBody(event, a, calendarFileUrl) })
            sms[a] = 'sent'
          } catch (err) {
            sms[a] = `error:${String(err).slice(0, 200)}`
          }
        }
      }
    }
  }

  return { recipients, sms }
}
