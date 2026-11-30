// The Google-Calendar-style time picker (2026-11-28). David: "match google calendar — 15 min
// increments, simple design". These pin the pure logic behind it: what the list offers, how a
// typed time is understood, how durations read, and how the end follows the start.
import { describe, it, expect } from 'vitest'
import {
  parseTypedTime,
  pickerLabel,
  durationLabel,
  timeOptions,
  shiftEndKeepingDuration,
} from './timePicker'

describe('pickerLabel', () => {
  it('always shows minutes, Google-style', () => {
    expect(pickerLabel('13:00')).toBe('1:00pm')
    expect(pickerLabel('00:00')).toBe('12:00am')
    expect(pickerLabel('12:45')).toBe('12:45pm')
    expect(pickerLabel('09:15')).toBe('9:15am')
  })
})

describe('durationLabel', () => {
  it('reads like Google Calendar', () => {
    expect(durationLabel(0)).toBe('0 mins')
    expect(durationLabel(15)).toBe('15 mins')
    expect(durationLabel(60)).toBe('1 hr')
    expect(durationLabel(90)).toBe('1.5 hrs')
    expect(durationLabel(75)).toBe('1 hr 15 mins')
    expect(durationLabel(120)).toBe('2 hrs')
  })
})

describe('timeOptions', () => {
  it('offers every 15 minutes across the day', () => {
    const all = timeOptions()
    expect(all).toHaveLength(96)
    expect(all[0]).toBe('00:00')
    expect(all[1]).toBe('00:15')
    expect(all[95]).toBe('23:45')
  })

  it('for an end picker, starts AT the start time (0 mins) and only goes forward', () => {
    const ends = timeOptions({ from: '12:45' })
    expect(ends[0]).toBe('12:45')
    expect(ends[1]).toBe('13:00')
    expect(ends.every((t) => t >= '12:45')).toBe(true)
  })
})

describe('parseTypedTime', () => {
  it.each([
    ['2:30pm', '14:30'],
    ['2:30 PM', '14:30'],
    ['2:30p', '14:30'],
    ['230p', '14:30'],
    ['2pm', '14:00'],
    ['2p', '14:00'],
    ['14:30', '14:30'],
    ['1430', '14:30'],
    ['9', '09:00'],
    ['12am', '00:00'],
    ['12pm', '12:00'],
    ['12:15a', '00:15'],
  ])('understands %s as %s', (typed, want) => {
    expect(parseTypedTime(typed)).toBe(want)
  })

  it('keeps an exact typed minute (not forced to 15)', () => {
    expect(parseTypedTime('2:20pm')).toBe('14:20')
  })

  it.each(['', 'abc', '25:00', '13pm', '2:75', '0pm'])('rejects %j', (typed) => {
    expect(parseTypedTime(typed)).toBeNull()
  })
})

describe('shiftEndKeepingDuration', () => {
  it('moves the end with the start so the length stays the same (Google behaviour)', () => {
    expect(shiftEndKeepingDuration('15:00', '18:00', '16:00')).toBe('19:00')
    expect(shiftEndKeepingDuration('15:00', '18:00', '14:15')).toBe('17:15')
  })

  it('caps at 23:45 rather than wrapping past midnight', () => {
    expect(shiftEndKeepingDuration('15:00', '18:00', '22:00')).toBe('23:45')
  })

  it('leaves the end alone when there was no valid range to keep', () => {
    expect(shiftEndKeepingDuration('', '18:00', '16:00')).toBe('18:00')
    expect(shiftEndKeepingDuration('18:00', '15:00', '16:00')).toBe('15:00')
  })
})
