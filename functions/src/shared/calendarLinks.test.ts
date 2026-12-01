import { describe, it, expect } from 'vitest'
import { pacificOffset, googleCalendarUrl, outlookCalendarUrl, type CalendarEventInput } from './calendarLinks'

const ev: CalendarEventInput = {
  title: 'Little Lamb: Maria sitting',
  date: '2026-12-06',
  startTime: '15:00',
  endTime: '19:00',
  location: '12 Oak St #4, Santa Barbara & Co',
  details: 'Booked through Little Lamb Nannies.',
}

describe('pacificOffset', () => {
  it('is -08:00 in winter and -07:00 in summer (DST)', () => {
    expect(pacificOffset('2026-12-06', '15:00')).toBe('-08:00')
    expect(pacificOffset('2026-03-20', '15:00')).toBe('-07:00')
    expect(pacificOffset('2026-07-04', '09:00')).toBe('-07:00')
  })
})

describe('googleCalendarUrl', () => {
  it('builds a Google Calendar template link in Pacific time', () => {
    const url = new URL(googleCalendarUrl(ev))
    expect(url.origin + url.pathname).toBe('https://calendar.google.com/calendar/render')
    expect(url.searchParams.get('action')).toBe('TEMPLATE')
    expect(url.searchParams.get('dates')).toBe('20261206T150000/20261206T190000')
    expect(url.searchParams.get('ctz')).toBe('America/Los_Angeles')
    expect(url.searchParams.get('text')).toBe('Little Lamb: Maria sitting')
    // & and # in an address must survive the round trip, not split the query string
    expect(url.searchParams.get('location')).toBe('12 Oak St #4, Santa Barbara & Co')
    expect(url.searchParams.get('details')).toBe('Booked through Little Lamb Nannies.')
  })
})

describe('outlookCalendarUrl', () => {
  it('builds an Outlook compose link with offset-qualified times', () => {
    const url = new URL(outlookCalendarUrl(ev))
    expect(url.origin + url.pathname).toBe('https://outlook.live.com/calendar/0/deeplink/compose')
    expect(url.searchParams.get('startdt')).toBe('2026-12-06T15:00:00-08:00')
    expect(url.searchParams.get('enddt')).toBe('2026-12-06T19:00:00-08:00')
    expect(url.searchParams.get('subject')).toBe('Little Lamb: Maria sitting')
    expect(url.searchParams.get('location')).toBe('12 Oak St #4, Santa Barbara & Co')
    expect(url.searchParams.get('path')).toBe('/calendar/action/compose')
  })
})
