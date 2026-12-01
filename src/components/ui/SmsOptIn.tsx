import { useId } from 'react'

interface SmsOptInProps {
  checked: boolean
  onChange: (on: boolean) => void
}

/**
 * Consent to booking-confirmation texts (TCPA). Always rendered UNCHECKED unless the user has
 * already opted in: consent must be an affirmative act, never a default. Sits next to the phone
 * field it applies to. The disclosure line is the carrier-required "rates may apply / STOP".
 */
export function SmsOptIn({ checked, onChange }: SmsOptInProps) {
  const helpId = useId()
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-ll-input border-1.5 border-ll-sand bg-ll-paper p-3">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-describedby={helpId}
        className="mt-0.5 h-5 w-5 shrink-0 rounded accent-ll-sage-deep"
      />
      <span>
        <span className="block text-sm font-semibold text-ll-ink">Text me booking confirmations</span>
        <span id={helpId} className="mt-0.5 block text-xs text-ll-ink">
          Msg &amp; data rates may apply. Reply STOP to opt out.
        </span>
      </span>
    </label>
  )
}
