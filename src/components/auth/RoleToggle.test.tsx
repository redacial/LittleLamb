// WCAG 4.1.2 / 2.1.1 — the ARIA radio-group keyboard contract (a11y plan Task 6; audit K-3).
// A screen reader announces these as "radio, 1 of 2", which promises: one tab stop for the whole
// group, and Arrow keys to move between options. Without that, a keyboard user hears "radio" and
// then the keys they were told to use do nothing.
import { describe, it, expect } from 'vitest'
import { useState } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RoleToggle, type SignupRole } from './RoleToggle'
import { YesNo } from '../ui/YesNo'

function Role() {
  const [v, setV] = useState<SignupRole>('family')
  return <RoleToggle value={v} onChange={setV} />
}
function YN() {
  const [v, setV] = useState(true)
  return <YesNo label="Has pets" value={v} onChange={setV} />
}

describe.each([
  ['RoleToggle', Role, "I'm a Family", "I'm a Nanny"],
  ['YesNo', YN, 'Yes', 'No'],
] as const)('%s radio group keyboard', (_name, Comp, first, second) => {
  it('is a single tab stop: only the checked radio is tabbable', () => {
    render(<Comp />)
    expect(screen.getByRole('radio', { name: first }).tabIndex).toBe(0)
    expect(screen.getByRole('radio', { name: second }).tabIndex).toBe(-1)
  })

  it('ArrowRight / ArrowDown moves focus to and selects the next option', async () => {
    const user = userEvent.setup()
    render(<Comp />)
    screen.getByRole('radio', { name: first }).focus()
    await user.keyboard('{ArrowRight}')
    const next = screen.getByRole('radio', { name: second })
    expect(document.activeElement).toBe(next)
    expect(next.getAttribute('aria-checked')).toBe('true')
  })

  it('ArrowLeft wraps from the first option to the last', async () => {
    const user = userEvent.setup()
    render(<Comp />)
    screen.getByRole('radio', { name: first }).focus()
    await user.keyboard('{ArrowLeft}')
    expect(screen.getByRole('radio', { name: second }).getAttribute('aria-checked')).toBe('true')
  })
})
