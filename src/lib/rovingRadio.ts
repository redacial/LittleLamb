// Keyboard contract for custom ARIA radio groups (WAI-ARIA APG "Radio Group" pattern).
// WCAG 2.1.1 / 4.1.2: role="radio" promises one tab stop per group and Arrow-key movement, so
// every custom radiogroup must deliver it. Used by RoleToggle and YesNo.
import type { KeyboardEvent } from 'react'

/** tabIndex for one option: only the checked one (or the first, if none is checked) is tabbable. */
export function radioTabIndex(index: number, checkedIndex: number): 0 | -1 {
  const stop = checkedIndex >= 0 ? checkedIndex : 0
  return index === stop ? 0 : -1
}

/**
 * onKeyDown for a radiogroup container. Arrow keys move focus AND selection (wrapping), Home/End
 * jump to the ends. `select(i)` commits the new value; focus follows to the matching radio.
 */
export function radioGroupKeyDown(
  e: KeyboardEvent<HTMLElement>,
  count: number,
  currentIndex: number,
  select: (index: number) => void,
) {
  const radios = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'))
  const focused = radios.indexOf(e.target as HTMLElement)
  const from = focused >= 0 ? focused : currentIndex
  let next: number
  switch (e.key) {
    case 'ArrowRight':
    case 'ArrowDown':
      next = (from + 1) % count
      break
    case 'ArrowLeft':
    case 'ArrowUp':
      next = (from - 1 + count) % count
      break
    case 'Home':
      next = 0
      break
    case 'End':
      next = count - 1
      break
    default:
      return
  }
  e.preventDefault()
  select(next)
  radios[next]?.focus()
}
