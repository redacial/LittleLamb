// The Google-Calendar-style time picker replacing the native <input type="time"> (whose
// segmented hour/minute "blocks" with blue selection David disliked). It is an editable
// combobox (WAI-ARIA APG): type a time, or open a 15-minute list and pick one.
import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { TimeSelect } from './TimeSelect'

function Harness({ initial = '15:00', from, onChange }: { initial?: string; from?: string; onChange?: (v: string) => void }) {
  const [v, setV] = useState(initial)
  return (
    <TimeSelect
      label="Start"
      value={v}
      durationFrom={from}
      onChange={(next) => {
        setV(next)
        onChange?.(next)
      }}
    />
  )
}

describe('TimeSelect', () => {
  it('is a text combobox, not a native time input', () => {
    render(<Harness />)
    const box = screen.getByRole('combobox', { name: 'Start' })
    expect(box).toHaveAttribute('type', 'text')
    expect(box).toHaveValue('3:00pm')
  })

  it('opens a list of 15-minute times when clicked', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('combobox', { name: 'Start' }))
    const options = screen.getAllByRole('option')
    expect(options).toHaveLength(96)
    expect(options[1]).toHaveTextContent('12:15am')
    // the current value is the selected option
    expect(screen.getByRole('option', { name: '3:00pm' })).toHaveAttribute('aria-selected', 'true')
  })

  it('picks a time from the list', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<Harness onChange={onChange} />)
    await user.click(screen.getByRole('combobox', { name: 'Start' }))
    await user.click(screen.getByRole('option', { name: '4:15pm' }))
    expect(onChange).toHaveBeenLastCalledWith('16:15')
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Start' })).toHaveValue('4:15pm')
  })

  it('accepts a typed time on Enter', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<Harness onChange={onChange} />)
    const box = screen.getByRole('combobox', { name: 'Start' })
    await user.clear(box)
    await user.type(box, '2:30p{Enter}')
    expect(onChange).toHaveBeenLastCalledWith('14:30')
    expect(box).toHaveValue('2:30pm')
  })

  it('reverts nonsense on blur instead of saving it', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(
      <>
        <Harness onChange={onChange} />
        <button>elsewhere</button>
      </>,
    )
    const box = screen.getByRole('combobox', { name: 'Start' })
    await user.clear(box)
    await user.type(box, 'banana')
    await user.click(screen.getByRole('button', { name: 'elsewhere' }))
    expect(onChange).not.toHaveBeenCalled()
    expect(box).toHaveValue('3:00pm')
  })

  it('is keyboard operable: arrows move, Enter picks, Escape closes', async () => {
    const onChange = vi.fn()
    const user = userEvent.setup()
    render(<Harness onChange={onChange} />)
    const box = screen.getByRole('combobox', { name: 'Start' })
    box.focus()
    await user.keyboard('{ArrowDown}')
    expect(box).toHaveAttribute('aria-expanded', 'true')
    await user.keyboard('{ArrowDown}{Enter}')
    expect(onChange).toHaveBeenLastCalledWith('15:15')
    await user.keyboard('{ArrowDown}{Escape}')
    expect(box).toHaveAttribute('aria-expanded', 'false')
  })

  it('as an end picker, starts at the start time and shows durations', async () => {
    const user = userEvent.setup()
    render(<Harness initial="14:15" from="12:45" />)
    await user.click(screen.getByRole('combobox', { name: 'Start' }))
    const options = screen.getAllByRole('option')
    expect(options[0]).toHaveTextContent('12:45pm (0 mins)')
    expect(options[1]).toHaveTextContent('1:00pm (15 mins)')
    expect(options[4]).toHaveTextContent('1:45pm (1 hr)')
  })
})
