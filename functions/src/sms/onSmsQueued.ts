// sms_outbox/{id} trigger (D85): sends one queued booking text through Twilio. Kept separate from
// onMailCreated so the Twilio secrets bind only here — the email pipeline deploys and runs without
// them. Same at-least-once claim pattern as mail: pending → sending in a transaction, so a
// duplicate trigger delivery never double-texts.
import { onDocumentCreated } from 'firebase-functions/v2/firestore'
import { defineSecret } from 'firebase-functions/params'
import { logger } from 'firebase-functions/v2'
import { FieldValue } from 'firebase-admin/firestore'
import { db } from '../firebase'
import { REGION } from '../config'
import { sendTwilioSms } from './twilio'

// Declared here, not in config.ts: defineSecret registers globally on import, and the CLI requires
// a value for every registered secret on any deploy. This module is only imported once its export
// in index.ts is uncommented — i.e. after the Twilio secrets exist.
const TWILIO_ACCOUNT_SID = defineSecret('TWILIO_ACCOUNT_SID')
const TWILIO_AUTH_TOKEN = defineSecret('TWILIO_AUTH_TOKEN')
const TWILIO_FROM = defineSecret('TWILIO_FROM')

export const onSmsQueued = onDocumentCreated(
  { document: 'sms_outbox/{id}', region: REGION, secrets: [TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM] },
  async (evt) => {
    const ref = evt.data?.ref
    if (!ref) return

    const claimed = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref)
      const data = snap.data()
      if (!data || data.status !== 'pending') return null
      tx.update(ref, { status: 'sending' })
      return data as { to: string; body: string }
    })
    if (!claimed) return

    // Re-check the switch at send time so turning texting off stops anything still queued.
    const enabled = (await db.collection('config').doc('sms').get()).data()?.enabled === true
    if (!enabled) {
      await ref.update({ status: 'skipped', reason: 'disabled', sentAt: FieldValue.serverTimestamp() })
      return
    }

    try {
      await sendTwilioSms(
        { accountSid: TWILIO_ACCOUNT_SID.value(), authToken: TWILIO_AUTH_TOKEN.value(), from: TWILIO_FROM.value() },
        { to: claimed.to, body: claimed.body },
      )
      await ref.update({ status: 'sent', sentAt: FieldValue.serverTimestamp() })
    } catch (err) {
      logger.error('sms: send failed', { err: String(err) })
      await ref.update({ status: 'error', error: String(err), sentAt: FieldValue.serverTimestamp() })
    }
  },
)
