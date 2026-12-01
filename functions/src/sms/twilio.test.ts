import { describe, it, expect, vi } from 'vitest'
import { sendTwilioSms } from './twilio'

const creds = { accountSid: 'AC123', authToken: 'secret', from: '+18055550100' }

describe('sendTwilioSms', () => {
  it('posts a form-encoded message with basic auth to the account Messages endpoint', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ sid: 'SM1' }), { status: 201 }))
    await sendTwilioSms(creds, { to: '+18054445456', body: 'Hi & bye' }, fetchFn as unknown as typeof fetch)
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.twilio.com/2010-04-01/Accounts/AC123/Messages.json')
    expect(init.method).toBe('POST')
    const headers = init.headers as Record<string, string>
    expect(headers.Authorization).toBe(`Basic ${Buffer.from('AC123:secret').toString('base64')}`)
    expect(headers['Content-Type']).toBe('application/x-www-form-urlencoded')
    const form = new URLSearchParams(init.body as string)
    expect(form.get('To')).toBe('+18054445456')
    expect(form.get('From')).toBe('+18055550100')
    expect(form.get('Body')).toBe('Hi & bye')
  })

  it('throws with Twilio’s message on failure', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ message: 'Unverified number' }), { status: 400 }))
    await expect(
      sendTwilioSms(creds, { to: '+18054445456', body: 'x' }, fetchFn as unknown as typeof fetch),
    ).rejects.toThrow(/400.*Unverified number/)
  })
})
