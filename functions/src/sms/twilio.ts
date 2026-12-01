// Minimal Twilio SMS sender over the REST API (no SDK dependency). Credentials come from bound
// secrets in onSmsQueued.ts; fetch is injectable for tests.

export interface TwilioCreds {
  accountSid: string
  authToken: string
  /** Twilio phone number (E.164) registered for A2P 10DLC. */
  from: string
}

export async function sendTwilioSms(
  creds: TwilioCreds,
  msg: { to: string; body: string },
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  const res = await fetchFn(`https://api.twilio.com/2010-04-01/Accounts/${creds.accountSid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${creds.accountSid}:${creds.authToken}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: msg.to, From: creds.from, Body: msg.body }).toString(),
  })
  if (!res.ok) {
    let detail = ''
    try {
      detail = ((await res.json()) as { message?: string }).message ?? ''
    } catch {
      /* non-JSON error body */
    }
    throw new Error(`Twilio ${res.status}: ${detail}`.trim())
  }
}
