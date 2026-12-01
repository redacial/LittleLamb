// DocReader backed by the Admin SDK (bypasses security rules — trusted server code only).
import { db } from '../firebase'
import type { DocReader } from './recipients'

export const adminReader: DocReader = {
  async get(col, id) {
    const snap = await db.collection(col).doc(id).get()
    return snap.exists ? (snap.data() as Record<string, unknown>) : null
  },
}
