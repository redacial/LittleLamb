import { describe, it, expect } from 'vitest'
import { formatDateLong, formatDateShort, formatTimeRange, durationLabel, minutesBetween } from './bookingFormat'

describe('formatDateLong', () => {
  it('reads like a person wrote it', () => {
    expect(formatDateLong('2026-12-06')).toBe('Sunday, Dec 6')
    expect(formatDateLong('2026-03-20')).toBe('Friday, Mar 20')
  })
})

describe('formatDateShort', () => {
  it('is compact enough for a text message', () => {
    expect(formatDateShort('2026-12-06')).toBe('Sun Dec 6')
  })
})

describe('formatTimeRange', () => {
  it('shares the am/pm when both ends are on the same side of noon', () => {
    expect(formatTimeRange('15:00', '19:00')).toBe('3:00 – 7:00pm')
  })
  it('spells out both when the range crosses noon', () => {
    expect(formatTimeRange('09:00', '12:30')).toBe('9:00am – 12:30pm')
  })
  it('handles midnight and noon', () => {
    expect(formatTimeRange('00:00', '01:00')).toBe('12:00 – 1:00am')
    expect(formatTimeRange('12:00', '13:15')).toBe('12:00 – 1:15pm')
  })
})

describe('durationLabel', () => {
  it.each([
    [45, '45 mins'],
    [60, '1 hr'],
    [90, '1.5 hrs'],
    [75, '1 hr 15 mins'],
    [240, '4 hrs'],
  ])('%i minutes → %s', (m, want) => {
    expect(durationLabel(m)).toBe(want)
  })
})

describe('minutesBetween', () => {
  it('measures a same-day booking', () => {
    expect(minutesBetween('15:00', '19:00')).toBe(240)
  })
})
