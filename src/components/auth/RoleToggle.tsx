import { cn } from '../../lib/cn'
import { radioGroupKeyDown, radioTabIndex } from '../../lib/rovingRadio'

type SignupRole = 'family' | 'nanny'

interface RoleToggleProps {
  value: SignupRole
  onChange: (role: SignupRole) => void
}

/** "I am a Family / I am a Nanny" segmented control from the login/signup spec. */
const ROLES = ['family', 'nanny'] as const

export function RoleToggle({ value, onChange }: RoleToggleProps) {
  const checked = ROLES.indexOf(value)
  return (
    <div
      role="radiogroup"
      aria-label="I am a"
      onKeyDown={(e) => radioGroupKeyDown(e, ROLES.length, checked, (i) => onChange(ROLES[i]))}
      className="grid grid-cols-2 gap-1 rounded-full bg-ll-sand p-1"
    >
      {ROLES.map((role, i) => {
        const active = value === role
        return (
          <button
            key={role}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={radioTabIndex(i, checked)}
            onClick={() => onChange(role)}
            className={cn(
              'rounded-full px-4 py-2 text-sm font-bold transition-colors',
              active ? 'bg-ll-paper text-ll-ink shadow-soft' : 'text-ll-ink hover:text-ll-ink',
            )}
          >
            {role === 'family' ? "I'm a Family" : "I'm a Nanny"}
          </button>
        )
      })}
    </div>
  )
}

export type { SignupRole }
