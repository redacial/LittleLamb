// mail/{id} trigger: the client writes a `mail` request doc via notify(); this sends it.
// Delivery itself (per-audience emails, add-to-calendar link, opted-in texts) is deliver.ts (D85).
//
// The client already computed the exact NotificationEvent + payload at the call site,
// so we persist and send THAT rather than re-deriving from a data diff. The doc id is
// the idempotency key: onDocumentCreated is at-least-once, so we transactionally claim
// the doc (pending -> sending) before calling Resend and never send a doc twice.

import { onDocumentCreated } from 'firebase-functions/v2/firestore'
import { logger } from 'firebase-functions/v2'
import { FieldValue } from 'firebase-admin/firestore'
import { db } from '../firebase'
import { REGION, RESEND_API_KEY, MAIL_QUOTA, APP_URL } from '../config'
import { checkQuota } from './quota'
import type { NotificationEvent } from '../shared/notifications-events'
import { sendEmail } from './resend'
import { adminReader } from './adminReader'
import { deliver } from './deliver'
import { newCalendarToken } from '../calendar/calendarFile'

/** Texting is switched on by admin via config/sms { enabled: true } — no redeploy needed. */
async function smsEnabled(): Promise<boolean> {
  const snap = await db.collection('config').doc('sms').get()
  return snap.data()?.enabled === true
}

export const onMailCreated = onDocumentCreated(
  { document: 'mail/{id}', region: REGION, secrets: [RESEND_API_KEY] },
  async (evt) => {
    const ref = evt.data?.ref
    if (!ref) return

    // Claim the doc so a duplicate delivery of this trigger is a no-op — and, in the SAME
    // transaction, meter the enqueuing user against their daily quota. Metering here rather
    // than in a second transaction is what makes the cap real: a flood of concurrent docs
    // all read-modify-write the same counter under contention, so none of them can slip
    // past by racing. Rules already force createdBy to equal the caller's own uid, so the
    // meter can't be evaded by attributing sends to someone else.
    const outcome = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref)
      const data = snap.data()
      if (!data || data.status !== 'pending') return { kind: 'skip' as const }

      // Server-enqueued mail (quarterlyCharge, recurringAutoCancel) has no createdBy —
      // it's our own scheduled code, not user-triggered, so it is exempt.
      const createdBy = typeof data.createdBy === 'string' ? data.createdBy : null
      if (createdBy) {
        const quotaRef = db.collection('mail_quota').doc(createdBy)
        const quotaSnap = await tx.get(quotaRef)
        const q = quotaSnap.data()
        const current =
          q && typeof q.day === 'string' && typeof q.count === 'number'
            ? { day: q.day, count: q.count }
            : null

        const decision = checkQuota(current, new Date(), MAIL_QUOTA.maxPerUserPerDay)
        tx.set(quotaRef, decision.next, { merge: true })

        if (!decision.allowed) {
          // Terminal, not retried: mark it and never call the provider.
          tx.update(ref, { status: 'quota_exceeded', sentAt: FieldValue.serverTimestamp() })
          return { kind: 'over_quota' as const, createdBy }
        }
      }

      tx.update(ref, { status: 'sending', attempts: FieldValue.increment(1) })
      return { kind: 'claimed' as const, data: data as { event: NotificationEvent; attempts?: number } }
    })

    if (outcome.kind === 'skip') return // already handled (or not pending)
    if (outcome.kind === 'over_quota') {
      logger.warn('mail: daily quota exceeded, not sent', {
        uid: outcome.createdBy,
        cap: MAIL_QUOTA.maxPerUserPerDay,
      })
      return
    }
    const claimed = outcome.data

    const event = claimed.event
    try {
      const result = await deliver(ref.id, event, {
        reader: adminReader,
        sendEmail,
        // Queued, not sent here: onSmsQueued holds the Twilio secrets (see sms/onSmsQueued.ts).
        sendSms: async ({ to, body }) => {
          await db.collection('sms_outbox').add({
            to,
            body,
            mailId: ref.id,
            status: 'pending',
            createdAt: FieldValue.serverTimestamp(),
          })
        },
        createCalendarLink: async (bookingId) => {
          const token = newCalendarToken()
          await db.collection('calendar_links').doc(token).set({
            bookingId,
            createdAt: FieldValue.serverTimestamp(),
          })
          return `${APP_URL}/cal?t=${token}`
        },
        smsEnabled: await smsEnabled().catch(() => false),
      })

      if (result.recipients.length === 0) {
        logger.warn('mail: no resolvable recipients', { type: event.type })
        await ref.update({ status: 'skipped', reason: 'no_recipients', sentAt: FieldValue.serverTimestamp() })
        return
      }
      await ref.update({
        status: 'sent',
        sentAt: FieldValue.serverTimestamp(),
        recipients: result.recipients,
        sms: result.sms,
      })
    } catch (err) {
      logger.error('mail: send failed', { type: event.type, err: String(err) })
      // Leave a trail; a small ops job / manual retry can reset status to 'pending'.
      await ref.update({ status: 'error', error: String(err), sentAt: FieldValue.serverTimestamp() })
    }
  },
)
