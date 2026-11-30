import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { cn } from '../../lib/cn'
import { hhmmToMinutes } from '../../lib/time'
import { durationLabel, parseTypedTime, pickerLabel, timeOptions } from '../../lib/timePicker'
import { fieldBase } from './Input'

// Google-Calendar-style time picker replacing the native <input type="time"> (whose segmented
// hour/minute blocks David disliked). An editable combobox per the WAI-ARIA APG: type a time
// ("2:30p", "1430"), or open a 15-minute list and pick one. Value in/out is "HH:MM" (24h).
// Pass `durationFrom` (the start time) to make it an END picker: the list begins at the start
// and each option shows the resulting length, e.g. "1:45pm (1 hr)".

interface TimeSelectProps {
  label: string
  value: string
  onChange: (hhmm: string) => void
  durationFrom?: string
  /** Keep the label for screen readers only (e.g. compact rows that name the field in context). */
  hideLabel?: boolean
  hint?: string
  error?: string
  disabled?: boolean
  id?: string
  className?: string
}

export function TimeSelect({
  label,
  value,
  onChange,
  durationFrom,
  hideLabel,
  hint,
  error,
  disabled,
  id,
  className,
}: TimeSelectProps) {
  const auto = useId()
  const fieldId = id ?? auto
  const listId = `${fieldId}-list`
  const optionId = (i: number) => `${fieldId}-opt-${i}`

  const options = useMemo(() => timeOptions({ from: durationFrom }), [durationFrom])
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<string | null>(null) // non-null while the user is typing
  const [active, setActive] = useState(-1)
  const listRef = useRef<HTMLUListElement>(null)

  const selectedIndex = options.indexOf(value)

  // Keep the highlighted (or selected) option in view whenever the list moves.
  useEffect(() => {
    if (!open) return
    const i = active >= 0 ? active : selectedIndex
    if (i < 0) return
    const el = listRef.current?.querySelector<HTMLElement>(`#${CSS.escape(optionId(i))}`)
    el?.scrollIntoView?.({ block: 'nearest' })
    // optionId is derived from fieldId, which is stable
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, active, selectedIndex])

  function openList() {
    if (disabled) return
    setOpen(true)
    setActive(selectedIndex)
  }

  function close() {
    setOpen(false)
    setActive(-1)
  }

  function commit(hhmm: string) {
    setDraft(null)
    close()
    if (hhmm !== value) onChange(hhmm)
  }

  /** Accept a valid typed time; revert anything else to the current value. */
  function settleDraft() {
    const parsed = draft === null ? null : parseTypedTime(draft)
    if (parsed) commit(parsed)
    else {
      setDraft(null)
      close()
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    switch (e.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        e.preventDefault()
        if (!open) return openList()
        const step = e.key === 'ArrowDown' ? 1 : -1
        const from = active >= 0 ? active : selectedIndex
        const next = from < 0 ? 0 : Math.min(options.length - 1, Math.max(0, from + step))
        setActive(next)
        return
      }
      case 'Enter':
        if (open && active >= 0 && draft === null) {
          e.preventDefault()
          return commit(options[active])
        }
        if (draft !== null) {
          e.preventDefault()
          return settleDraft()
        }
        return
      case 'Escape':
        if (open || draft !== null) {
          e.preventDefault()
          setDraft(null)
          close()
        }
        return
    }
  }

  function optionText(hhmm: string): string {
    const base = pickerLabel(hhmm)
    if (!durationFrom) return base
    return `${base} (${durationLabel(hhmmToMinutes(hhmm) - hhmmToMinutes(durationFrom))})`
  }

  return (
    <div className={cn(!hideLabel && 'space-y-1.5', className)}>
      <label htmlFor={fieldId} className={hideLabel ? 'sr-only' : 'block text-label font-medium text-ll-ink'}>
        {label}
      </label>
      <div className="relative">
        <input
          id={fieldId}
          type="text"
          role="combobox"
          inputMode="text"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
          aria-invalid={!!error}
          disabled={disabled}
          value={draft ?? pickerLabel(value)}
          onClick={() => (open ? close() : openList())}
          onChange={(e) => {
            setDraft(e.target.value)
            setOpen(true)
            setActive(-1)
          }}
          onKeyDown={onKeyDown}
          onBlur={settleDraft}
          className={cn(fieldBase, 'cursor-pointer', error && 'border-red-400')}
        />
        {open && (
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={label}
            className="absolute left-0 z-30 mt-1 max-h-60 w-full min-w-[11rem] overflow-y-auto rounded-ll-input border border-ll-warm-gray/20 bg-white py-1 shadow-lg"
          >
            {options.map((t, i) => {
              const selected = t === value
              return (
                <li
                  key={t}
                  id={optionId(i)}
                  role="option"
                  aria-selected={selected}
                  // keep focus in the input so blur doesn't fire before the click lands
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => commit(t)}
                  className={cn(
                    'cursor-pointer px-4 py-2 text-sm text-ll-ink',
                    i === active ? 'bg-ll-note-sage' : 'hover:bg-ll-paper',
                    selected && 'font-semibold text-ll-brand-sage-ink',
                  )}
                >
                  {optionText(t)}
                </li>
              )
            })}
          </ul>
        )}
      </div>
      {error ? (
        <p className="text-sm text-red-600">{error}</p>
      ) : hint ? (
        <p className="text-sm text-ll-ink">{hint}</p>
      ) : null}
    </div>
  )
}
