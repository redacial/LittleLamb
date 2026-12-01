// HTTPS wrapper for the add-to-calendar link (D85). Served at littlelambnannies.com/cal?t=<token>
// through a hosting rewrite (firebase.json). GET only; everything else is in calendarFile.ts.
import { onRequest } from 'firebase-functions/v2/https'
import { logger } from 'firebase-functions/v2'
import { REGION } from '../config'
import { adminReader } from '../email/adminReader'
import { calendarFile } from './calendarFile'

export const bookingCalendar = onRequest(
  // Capped: each request is two doc reads, and tokens are unguessable — this bounds cost if the
  // URL is hammered rather than relying on per-IP limits we can't enforce cheaply here.
  { region: REGION, maxInstances: 5, concurrency: 40, cors: false },
  async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.status(405).set('Allow', 'GET').send('Method not allowed')
      return
    }
    const token = typeof req.query.t === 'string' ? req.query.t : ''
    try {
      const out = await calendarFile(adminReader, token)
      res.status(out.status).set(out.headers).send(out.body)
    } catch (err) {
      logger.error('bookingCalendar failed', { err: String(err) })
      res.status(500).set('Cache-Control', 'no-store').send('Something went wrong. Please try again.')
    }
  },
)
