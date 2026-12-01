// Pure email rendering: NotificationEvent (+ who it's for) -> { subject, html, text, ical? }.
//
// One case per variant, exhaustive over the union (the `never` default makes a missing case a
// COMPILE error). No Firebase, no network — fully unit-tested.
//
// Booking emails use the newsletter shell (D85): a headline written for the reader, a details
// "ticket", and — for confirmations — add-to-calendar buttons (Google, Outlook, Apple/other). The
// family and the sitter each get their own copy; send.ts renders once per audience. The .ics
// invite is still attached as a fallback for every confirmation / cancellation.

import type { NotificationEvent, BookingNotificationBase } from '../shared/notifications-events'
import { buildICalEvent } from '../shared/ical'
import { formatDateLong, formatDateShort, formatTimeRange, durationLabel, minutesBetween } from '../shared/bookingFormat'
import { googleCalendarUrl, outlookCalendarUrl } from '../shared/calendarLinks'
import { APP_URL, EMAIL_FROM } from '../config'
import { shell, ticket, calendarButtons, esc, C } from './layout'

export type Audience = 'family' | 'nanny'

export interface RenderContext {
  /** Who this copy is for. Defaults from the event's `to` (family first for 'family+nanny'). */
  audience?: Audience
  /** Hosted .ics URL (bookingCalendar?t=…) for the "Apple / other" button and the text part. */
  calendarFileUrl?: string
}

export interface RenderedEmail {
  subject: string
  html: string
  text: string
  ical?: { content: string; method: 'REQUEST' | 'CANCEL' }
}

const BRAND = 'Little Lamb Nannies'

function defaultAudience(event: NotificationEvent): Audience {
  return event.to === 'nanny' ? 'nanny' : 'family'
}

function invite(b: BookingNotificationBase, method: 'REQUEST' | 'CANCEL') {
  return {
    content: buildICalEvent(b, { method, organizer: EMAIL_FROM.replace(/.*<(.+)>.*/, '$1') }),
    method,
  }
}

function bookingsUrl(audience: Audience): string {
  return `${APP_URL}/${audience}/bookings`
}

/** What the calendar event is called in the reader's own calendar. */
function calendarTitle(b: BookingNotificationBase, audience: Audience): string {
  return audience === 'nanny'
    ? `Sitting for ${b.familyName} (Little Lamb)`
    : `${b.nannyName ?? 'Sitter'} — sitter (Little Lamb)`
}

// ── Booking emails ────────────────────────────────────────────────────────────────────────

interface BookingCopy {
  subject: string
  headline: string
  lede: string
  closing?: string
  /** Confirmations get calendar buttons; everything else doesn't. */
  addToCalendar: boolean
  ical?: 'REQUEST' | 'CANCEL'
}

function renderBooking(b: BookingNotificationBase, audience: Audience, copy: BookingCopy, ctx: RenderContext): RenderedEmail {
  const day = formatDateLong(b.date)
  const time = formatTimeRange(b.startTime, b.endTime)
  const length = durationLabel(minutesBetween(b.startTime, b.endTime))
  const other =
    audience === 'nanny'
      ? { label: 'Family', value: b.familyName }
      : { label: 'Sitter', value: b.nannyName ?? 'To be confirmed' }

  const blocks = [
    ticket([
      { label: 'Date', value: day },
      { label: 'Time', value: time, sub: length },
      other,
      { label: 'Address', value: b.address || 'On file in your booking' },
    ]),
  ]

  let google = ''
  let outlook = ''
  if (copy.addToCalendar) {
    const ev = {
      title: calendarTitle(b, audience),
      date: b.date,
      startTime: b.startTime,
      endTime: b.endTime,
      location: b.address,
      details: `Booked through Little Lamb Nannies.\nManage it: ${bookingsUrl(audience)}`,
    }
    google = googleCalendarUrl(ev)
    outlook = outlookCalendarUrl(ev)
    blocks.push(calendarButtons({ google, outlook, apple: ctx.calendarFileUrl }))
  }

  const html = shell({
    preheader: `${day} · ${time} — ${other.label.toLowerCase()}: ${other.value}`,
    headline: copy.headline,
    lede: copy.lede,
    blocks,
    closing: copy.closing,
    footerLink: { label: 'See all your bookings', href: bookingsUrl(audience) },
  })

  const text = [
    copy.headline,
    '',
    copy.lede,
    '',
    `Date:    ${day}`,
    `Time:    ${time} (${length})`,
    `${other.label}:  ${other.value}`,
    `Address: ${b.address}`,
    ...(copy.addToCalendar
      ? ['', 'Add to your calendar:', `Google:  ${google}`, `Outlook: ${outlook}`, ctx.calendarFileUrl ? `Apple / other: ${ctx.calendarFileUrl}` : 'Apple / other: open the attached invite']
      : []),
    ...(copy.closing ? ['', copy.closing] : []),
    '',
    `Your bookings: ${bookingsUrl(audience)}`,
    `${BRAND} · Santa Barbara, CA`,
  ].join('\n')

  return {
    subject: copy.subject,
    html,
    text,
    ical: copy.ical ? invite(b, copy.ical) : undefined,
  }
}

function bookingCopy(event: NotificationEvent & BookingNotificationBase, audience: Audience): BookingCopy {
  const sitter = event.nannyName ?? 'your sitter'
  const short = formatDateShort(event.date)
  const forSitter = audience === 'nanny'

  switch (event.type) {
    case 'booking_auto_confirmed':
      return forSitter
        ? {
            subject: `New booking: ${event.familyName} · ${short}`,
            headline: `You’re watching ${event.familyName}`,
            lede: 'A new booking just landed on your calendar. Here’s everything you need.',
            closing: 'Can’t make it? Contact Little Lamb as soon as you can so we can help the family.',
            addToCalendar: true,
            ical: 'REQUEST',
          }
        : {
            subject: `Booked: ${sitter} · ${short}`,
            headline: `You’re booked with ${sitter}`,
            lede: 'Everything’s set. Here are the details.',
            closing: 'Plans changed? You can cancel from your bookings page.',
            addToCalendar: true,
            ical: 'REQUEST',
          }

    case 'open_booking_picked_up':
      return forSitter
        ? {
            subject: `It’s yours: ${event.familyName} · ${short}`,
            headline: `You’re watching ${event.familyName}`,
            lede: 'You picked up this job, and it’s confirmed. The family has been told.',
            closing: 'Can’t make it after all? Contact Little Lamb right away.',
            addToCalendar: true,
            ical: 'REQUEST',
          }
        : {
            subject: `Booked: ${sitter} · ${short}`,
            headline: `${sitter} picked up your booking`,
            lede: 'Good news: your open request is now confirmed.',
            closing: 'Plans changed? You can cancel from your bookings page.',
            addToCalendar: true,
            ical: 'REQUEST',
          }

    case 'booking_request_accepted':
      return {
        subject: `Booked: ${sitter} · ${short}`,
        headline: `${sitter} accepted your request`,
        lede: 'Your booking is confirmed.',
        addToCalendar: true,
        ical: 'REQUEST',
      }

    case 'booking_request_sent':
      return {
        subject: `Request sent · ${short}`,
        headline: 'Your request is on its way',
        lede: 'This time is outside the sitter’s usual hours, so they’ll accept or decline. We’ll email you either way.',
        addToCalendar: false,
      }

    case 'booking_request_declined':
      return {
        subject: `Please rebook · ${short}`,
        headline: 'This one needs a new sitter',
        lede: `${sitter} couldn’t take this booking. Pick another sitter for this time and you’re set.`,
        addToCalendar: false,
      }

    case 'recurring_booking_auto_cancelled':
      return {
        subject: `Cancelled: recurring booking · ${short}`,
        headline: 'A recurring booking was cancelled',
        lede: forSitter
          ? 'Your availability changed, so this week’s booking was cancelled. The family has been told.'
          : `${sitter}’s availability changed, so this week’s booking was cancelled. There’s still time to book someone else.`,
        closing: 'The attached update removes it from most calendars automatically.',
        addToCalendar: false,
        ical: 'CANCEL',
      }

    case 'same_day_booking_outcome': {
      if (event.outcome === 'confirmed') {
        return {
          subject: `Booked today: ${sitter}`,
          headline: 'Your same-day booking is confirmed',
          lede: `${sitter} is all set for today.`,
          addToCalendar: true,
          ical: 'REQUEST',
        }
      }
      return event.outcome === 'pending'
        ? {
            subject: `Same-day request received · ${short}`,
            headline: 'We’re on it',
            lede: 'Same-day bookings are handled personally by our team. We’ll confirm shortly.',
            addToCalendar: false,
          }
        : {
            subject: `Same-day booking not possible · ${short}`,
            headline: 'We couldn’t find coverage',
            lede: 'We’re sorry — we couldn’t arrange a sitter for this same-day request.',
            addToCalendar: false,
          }
    }

    case 'booking_cancelled_by_family':
      return {
        subject: `Cancelled: ${event.familyName} · ${short}`,
        headline: 'A booking was cancelled',
        lede: `${event.familyName} cancelled this booking. Nothing else for you to do.`,
        closing: 'The attached update removes it from most calendars automatically.',
        addToCalendar: false,
        ical: 'CANCEL',
      }

    default:
      throw new Error(`not a booking event: ${event.type}`)
  }
}

// ── Account / billing emails (same shell, unchanged wording) ─────────────────────────────

function paragraph(html: string): string {
  return `<p style="margin:0;font-family:'DM Sans',Arial,sans-serif;font-size:16px;line-height:24px;color:${C.ink}">${html}</p>`
}

function simple(subject: string, headline: string, lede: string, extraHtml: string[] = [], extraText: string[] = []): RenderedEmail {
  return {
    subject,
    html: shell({ preheader: lede, headline, lede, blocks: extraHtml }),
    text: [headline, '', lede, ...(extraText.length ? ['', ...extraText] : []), '', `${BRAND} · Santa Barbara, CA`].join('\n'),
  }
}

export function renderEmail(event: NotificationEvent, ctx: RenderContext = {}): RenderedEmail {
  const audience = ctx.audience ?? defaultAudience(event)

  switch (event.type) {
    case 'booking_auto_confirmed':
    case 'booking_request_sent':
    case 'booking_request_accepted':
    case 'booking_request_declined':
    case 'open_booking_picked_up':
    case 'recurring_booking_auto_cancelled':
    case 'same_day_booking_outcome':
    case 'booking_cancelled_by_family':
      return renderBooking(event, audience, bookingCopy(event, audience), ctx)

    case 'application_status_updated': {
      const stageLabel: Record<string, string> = {
        application_received: 'Application received',
        under_review: 'Under review',
        interview_scheduled: 'Interview scheduled',
        decision_made: 'Decision made',
      }
      const label = stageLabel[event.stage] ?? event.stage
      const extra =
        event.stage === 'interview_scheduled'
          ? 'Please use the scheduling link in your dashboard to book your interview.'
          : ''
      return simple(
        `Application update — ${label}`,
        'Your application status changed',
        `Hi ${event.fullName}, your application is now at: ${label}.`,
        extra ? [paragraph(esc(extra))] : [],
        extra ? [extra] : [],
      )
    }

    case 'application_approved':
      return simple(
        `You're approved — welcome to ${BRAND}`,
        `Welcome, ${event.fullName}!`,
        'Your account is live. Log in to complete setup and get started.',
      )

    case 'application_rejected':
      return simple(
        `Application update — ${BRAND}`,
        'Application update',
        `Hi ${event.fullName}, thank you for applying. Unfortunately we're not able to move forward at this time.`,
      )

    case 'quarterly_invoice': {
      const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`
      const lines = [
        `Confirmed bookings: ${event.bookingCount}`,
        `Total: ${dollars(event.totalCents)}`,
        'A full breakdown is available on your Billing page, where you can download this invoice as a PDF at any time.',
        ...(event.dryRun ? ['Preview only — no payment was charged.'] : []),
      ]
      return simple(
        `Your ${BRAND} invoice — ${event.periodStart} to ${event.periodEnd}`,
        'Your quarterly invoice',
        `Hi ${event.familyName}, here is your invoice for ${event.periodStart} – ${event.periodEnd}.`,
        [ticket([
          { label: 'Confirmed bookings', value: String(event.bookingCount) },
          { label: 'Total', value: dollars(event.totalCents) },
        ]), paragraph(esc(lines[2])), ...(event.dryRun ? [paragraph(esc(lines[3]))] : [])],
        lines,
      )
    }

    default: {
      // Exhaustiveness guard — adding a variant without a case fails to compile.
      const _never: never = event
      throw new Error(`Unhandled notification event: ${JSON.stringify(_never)}`)
    }
  }
}
