import { useState } from 'react'
import { Card, CardLabel, Button } from './ui'
import { referralUrl } from '../lib/referral'

/** Share-your-referral-link panel. Lightweight attribution — no rewards (spec Part 16). */
export function ReferralCard({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)
  const url = referralUrl(code)

  async function copy() {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <Card surface="blush">
      <CardLabel>Your referral link</CardLabel>
      <p className="mt-1 text-sm text-ll-ink">
        Share Little Lamb with friends. We note who sent them.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <code className="flex-1 truncate rounded-ll-input border-1.5 border-ll-sand bg-ll-paper px-3 py-2 font-mono text-sm text-ll-ink">{url}</code>
        <Button size="sm" variant="secondary" onClick={copy}>
          {copied ? (
            <span className="inline-flex items-center gap-1">
              <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M3 8.5l3.5 3.5L13 4" />
              </svg>
              Copied
            </span>
          ) : (
            'Copy'
          )}
        </Button>
      </div>
    </Card>
  )
}
