// The delivery orchestration behind onMailCreated (D85): one email per audience with copy written
// for them, an add-to-calendar link minted for confirmations, and an opted-in text that can never
// break the email. Pure with injected deps, so it's tested without Firebase or providers.
import { describe, it, expect, vi } from 'vitest'
import { deliver, type DeliverDeps } from './deliver'
import type { DocReader } from './recipients'
import type { NotificationEvent } from '../shared/notifications-events'

const base = {
  bookingId: 'b1', familyId: 'f1', familyName: 'The Kims', nannyId: 'n1', nannyName: 'Maria',
  date: '2026-12-06', startTime: '15:00', endTime: '19:00', address: '12 Oak St',
}
const confirmed: NotificationEvent = { type: 'booking_auto_confirmed', to: 'family+nanny', ...base }
const cancelled: NotificationEvent = { type: 'booking_cancelled_by_family', to: 'nanny', ...base }

function reader(optIn = true): DocReader {
  const docs: Record<string, Record<string, unknown>> = {
    'users/f1': { email: 'fam@x.com', smsOptIn: optIn },
    'families/f1': { phone: '8054445456' },
    'users/n1': { email: 'nan@x.com', smsOptIn: optIn, phone: '8057052867' },
  }
  return { async get(col, id) { return docs[`${col}/${id}`] ?? null } }
}

function deps(over: Partial<DeliverDeps> = {}): DeliverDeps {
  return {
    reader: reader(),
    sendEmail: vi.fn(async () => {}),
    sendSms: vi.fn(async () => {}),
    createCalendarLink: vi.fn(async () => 'https://fn.example/bookingCalendar?t=tok'),
    smsEnabled: true,
    ...over,
  }
}

describe('deliver', () => {
  it('sends each audience its own email, keyed for idempotency per audience', async () => {
    const d = deps()
    const out = await deliver('mail1', confirmed, d)
    const calls = (d.sendEmail as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0])
    expect(calls).toHaveLength(2)
    const fam = calls.find((c) => c.to.includes('fam@x.com'))!
    const nan = calls.find((c) => c.to.includes('nan@x.com'))!
    expect(fam.subject).toMatch(/^Booked: Maria/)
    expect(nan.subject).toMatch(/^New booking: The Kims/)
    expect(fam.idempotencyKey).toBe('mail1-family')
    expect(nan.idempotencyKey).toBe('mail1-nanny')
    expect(fam.text).toContain('Sunday, Dec 6')
    expect(fam.html).toContain('https://fn.example/bookingCalendar?t=tok')
    expect(out.recipients.sort()).toEqual(['fam@x.com', 'nan@x.com'])
  })

  it('mints one calendar link for a confirmation, none for a cancellation', async () => {
    const d1 = deps()
    await deliver('m', confirmed, d1)
    expect(d1.createCalendarLink).toHaveBeenCalledTimes(1)
    expect(d1.createCalendarLink).toHaveBeenCalledWith('b1')

    const d2 = deps()
    await deliver('m', cancelled, d2)
    expect(d2.createCalendarLink).not.toHaveBeenCalled()
  })

  it('texts opted-in people on confirmations', async () => {
    const d = deps()
    const out = await deliver('m', confirmed, d)
    const sms = (d.sendSms as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0])
    expect(sms.map((s) => s.to).sort()).toEqual(['+18054445456', '+18057052867'])
    expect(sms.find((s) => s.to === '+18054445456')!.body).toMatch(/You’re booked with Maria/)
    expect(out.sms).toEqual({ family: 'sent', nanny: 'sent' })
  })

  it('does not text when texting is switched off', async () => {
    const d = deps({ smsEnabled: false })
    const out = await deliver('m', confirmed, d)
    expect(d.sendSms).not.toHaveBeenCalled()
    expect(out.sms).toEqual({ family: 'skipped:disabled', nanny: 'skipped:disabled' })
  })

  it('does not text people who have not opted in', async () => {
    const d = deps({ reader: reader(false) })
    const out = await deliver('m', confirmed, d)
    expect(d.sendSms).not.toHaveBeenCalled()
    expect(out.sms).toEqual({ family: 'skipped:no_consent', nanny: 'skipped:no_consent' })
  })

  it('a failed text never fails the email', async () => {
    const d = deps({ sendSms: vi.fn(async () => { throw new Error('twilio down') }) })
    const out = await deliver('m', confirmed, d)
    expect(d.sendEmail).toHaveBeenCalledTimes(2)
    expect(out.sms.family).toMatch(/^error:/)
  })

  it('still emails when the calendar link cannot be created (falls back to the attachment)', async () => {
    const d = deps({ createCalendarLink: vi.fn(async () => { throw new Error('write failed') }) })
    await deliver('m', confirmed, d)
    const fam = (d.sendEmail as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0]).find((c) => c.to.includes('fam@x.com'))!
    expect(fam.html).toMatch(/attached invite/i)
    expect(d.sendSms).not.toHaveBeenCalled() // a text without its calendar link isn't worth sending
  })

  it('reports nobody to email as an empty recipient list', async () => {
    const d = deps({ reader: { async get() { return null } } })
    const out = await deliver('m', confirmed, d)
    expect(out.recipients).toEqual([])
    expect(d.sendEmail).not.toHaveBeenCalled()
  })
})
