import { describe, it, expect, vi, beforeEach } from 'vitest'

// setSmsOptIn writes the TCPA consent record. The exact bytes matter: the rules accept ONLY a
// change to {smsOptIn, smsOptInAt}, opting in must be stamped with serverTimestamp(), and opting
// out must clear the stamp to null. Anything extra (updatedAt, a merge-set of the whole doc)
// would be rejected by the narrow rules branch.
vi.mock('../lib/firebase', () => ({ db: {} }))

const { updateDoc } = vi.hoisted(() => ({ updateDoc: vi.fn(async () => {}) }))

vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, ...path: string[]) => ({ path: path.join('/') }),
  getDoc: vi.fn(),
  setDoc: vi.fn(),
  updateDoc,
  serverTimestamp: () => 'SERVER_TS',
}))

import { setSmsOptIn } from './useProfile'

beforeEach(() => updateDoc.mockClear())

describe('setSmsOptIn', () => {
  it('opting in writes only smsOptIn=true + a server timestamp to the user’s own users doc', async () => {
    await setSmsOptIn('u1', true)
    expect(updateDoc).toHaveBeenCalledTimes(1)
    expect(updateDoc).toHaveBeenCalledWith({ path: 'users/u1' }, { smsOptIn: true, smsOptInAt: 'SERVER_TS' })
  })

  it('opting out writes smsOptIn=false and clears the timestamp', async () => {
    await setSmsOptIn('u1', false)
    expect(updateDoc).toHaveBeenCalledWith({ path: 'users/u1' }, { smsOptIn: false, smsOptInAt: null })
  })
})
