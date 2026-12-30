import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ago, agoShort, Day, dayInWords, daysOver, isDay, lasting, when, When, type Form } from './ago.tsx'
import { clockNow, onClock } from './clock.ts'

const MINUTE = 60_000
const now = Date.UTC(2026, 11, 26, 15, 0)

test('how long ago, in the words of the server', () => {
  const at = (minutes: number) => ago(now - minutes * MINUTE, now)
  expect([0, 0.99, 1, 2, 59, 60, 119, 120, 1439, 1440, 2880, 600_000].map(at)).toEqual([
    'less than a minute ago', 'less than a minute ago', '1 minute ago', '2 minutes ago',
    '59 minutes ago', '1 hour ago', '1 hour ago', '2 hours ago', '23 hours ago', '1 day ago',
    '2 days ago', '416 days ago',
  ])
})

test('a clock that was put back a little is no news, and by more nobody can tell', () => {
  expect(ago(now + 2 * MINUTE, now)).toBe('less than a minute ago')
  expect(ago(now + 2 * MINUTE + 1, now)).toBe('at an unknown time (the clock was changed)')
  expect(lasting(now + 2 * MINUTE + 1, now)).toBe('unknown')
})

test('how long it has been so, short', () => {
  const at = (minutes: number) => lasting(now - minutes * MINUTE, now)
  expect([0, 1, 12, 60, 200, 1440, 2880].map(at)).toEqual([
    'under 1 min', '1 min', '12 min', '1 hr', '3 hr', '1 day', '2 days',
  ])
})

test('how long ago, short', () => {
  const at = (minutes: number) => agoShort(now - minutes * MINUTE, now)
  expect([0, 1, 9, 60, 200, 2880].map(at)).toEqual([
    'under 1 min ago', '1 min ago', '9 min ago', '1 hr ago', '3 hr ago', '2 days ago',
  ])
  // Never "unknown ago".
  expect(agoShort(now + 3 * MINUTE, now)).toBe('at an unknown time')
})

/** In the time of this computer, whichever that is. */
const local = (...when: [number, number, number, number, number]) => new Date(...when).getTime()

test('a time in every form that the drawings have, back and ahead', () => {
  // A Saturday, 2:44 PM.
  const today = local(2026, 11, 26, 14, 44)
  const forms: Form[] = ['near', 'day', 'on', 'time', 'at', 'line', 'date']
  const said = (...then: [number, number, number, number, number]) =>
    // Between the time and AM or PM there is a narrow space.
    forms.map((form) => when(local(...then), today, form).replace(/\s/g, ' '))
  expect(said(2026, 11, 26, 14, 10)).toEqual([
    '2:10 PM', 'Today', 'today', '2:10 PM', 'today at 2:10 PM', 'Today, 2:10 PM', 'Saturday, December 26',
  ])
  expect(said(2026, 11, 26, 16, 10)).toEqual([
    '4:10 PM', 'Today', 'today', '4:10 PM', 'today at 4:10 PM', 'Today, 4:10 PM', 'Saturday, December 26',
  ])
  expect(said(2026, 11, 25, 16, 10)).toEqual([
    'Yesterday', 'Yesterday', 'yesterday', '4:10 PM', 'yesterday at 4:10 PM', 'Yesterday, 4:10 PM', 'Friday, December 25',
  ])
  expect(said(2026, 11, 27, 9, 0)).toEqual([
    'Tomorrow', 'Tomorrow', 'tomorrow', '9:00 AM', 'tomorrow at 9:00 AM', 'Tomorrow, 9:00 AM', 'Sunday, December 27',
  ])
  expect(said(2026, 11, 21, 9, 0)).toEqual([
    'Monday', 'Monday', 'Monday', '9:00 AM', 'Monday at 9:00 AM', 'Monday, 9:00 AM', 'Monday, December 21',
  ])
  // Ahead, a weekday only stands beside a time. Alone it could be the last one.
  expect(said(2026, 11, 29, 19, 0)).toEqual([
    'December 29', 'December 29', 'December 29', '7:00 PM', 'Tuesday at 7:00 PM', 'Tuesday, 7:00 PM', 'Tuesday, December 29',
  ])
  expect(said(2026, 11, 14, 9, 0)).toEqual([
    'December 14', 'December 14', 'December 14', '9:00 AM', 'December 14 at 9:00 AM', 'December 14, 9:00 AM', 'Monday, December 14',
  ])
  // In December everybody knows which January is meant.
  expect(when(local(2027, 0, 3, 9, 0), today, 'at')).toMatch(/^January 3 at 9:00\sAM$/)
  expect(when(local(2027, 7, 3, 9, 0), today, 'day')).toBe('August 3, 2027')
  expect(when(local(2025, 11, 19, 9, 0), today, 'day')).toBe('December 19, 2025')
  expect(when(local(2025, 11, 19, 9, 0), today, 'date')).toBe('Friday, December 19, 2025')
  expect(when(local(2026, 0, 5, 9, 0), today, 'day')).toBe('January 5')
})

test('a day begins at midnight, and not 24 hours ago', () => {
  const today = local(2026, 11, 26, 0, 30)
  expect(when(local(2026, 11, 26, 0, 5), today, 'near')).toMatch(/^12:05\sAM$/)
  expect(when(local(2026, 11, 25, 23, 55), today, 'near')).toBe('Yesterday')
  expect(when(local(2026, 11, 24, 23, 55), today, 'near')).toBe('Thursday')
  expect(when(local(2026, 11, 20, 0, 1), today, 'near')).toBe('Sunday')
  expect(when(local(2026, 11, 19, 23, 59), today, 'near')).toBe('December 19')
})

test('a day as it stands between others, whichever day it is now', () => {
  const today = local(2026, 11, 26, 14, 22)
  expect(when(local(2026, 11, 26, 9, 0), today, 'plain')).toBe('December 26')
  expect(when(local(2026, 11, 27, 9, 0), today, 'brief')).toBe('Sun, December 27')
  expect(when(local(2027, 0, 9, 9, 0), today, 'brief')).toBe('Sat, January 9')
  expect(when(local(2028, 0, 9, 9, 0), today, 'plain')).toBe('January 9, 2028')
  expect(when(local(2028, 0, 9, 9, 0), today, 'brief')).toBe('Sun, January 9, 2028')
})

test('a day without a time, such as when something is due', () => {
  const today = local(2026, 11, 26, 23, 59)
  const said = (on: string) => dayInWords(on, '2026-12-26', 'day')
  expect(['2026-12-20', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2027-01-15'].map(said)).toEqual([
    'Sunday', 'Yesterday', 'Today', 'Tomorrow', 'December 28', 'January 15',
  ])
  expect(dayInWords('2027-01-01', '2026-12-26', 'on')).toBe('January 1')
  expect(dayInWords('2026-12-27', '2026-12-26', 'on')).toBe('tomorrow')
  expect(dayInWords('2027-01-01', '2026-12-26', 'brief')).toBe('Fri, January 1')
  expect(dayInWords('2026-12-26', '2026-12-26', 'plain')).toBe('December 26')
  const over = (on: string) => daysOver(on, today)
  expect(['2026-12-28', '2026-12-26', '2026-12-25', '2026-12-24', '2025-12-26'].map(over)).toEqual([0, 0, 1, 2, 365])
  // What isn't a day is none, and never "Overdue by NaN days".
  for (const no of ['', '0000-01-01', '2026-13-01', '2026-02-30', 'soon', '2026-12-26T10:00:00Z']) {
    expect(isDay(no), no).toBe(false)
    expect(dayInWords(no, '2026-12-26', 'day'), no).toBe('')
    expect(over(no), no).toBe(0)
  }
})

test('a day of 23 or 25 hours is one day', () => {
  // Summer time begins and ends on these days in many places. Elsewhere it is as easy.
  for (const [month, day] of [[2, 8], [2, 29], [9, 25], [10, 1]] as const) {
    const evening = new Date(2026, month, day, 23, 30).getTime()
    expect(when(evening, new Date(2026, month, day + 1, 0, 10).getTime(), 'day')).toBe('Yesterday')
  }
})

const own = process.env['TZ']
beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
  if (own === undefined) delete process.env['TZ']
  else process.env['TZ'] = own
})

test('after a flight a day is still that day, and times are those of the new place', () => {
  const zones = ['America/New_York', 'Asia/Tokyo', 'America/Los_Angeles', 'Pacific/Kiritimati', 'Pacific/Pago_Pago', 'UTC']
  for (const [i, zone] of zones.entries()) {
    process.env['TZ'] = zone
    // It is one page all the time, and it is noon wherever it is now.
    const noon = new Date(2026, 11, 28, 12).getTime()
    vi.setSystemTime(noon)
    const drawn = (part: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(part).replace(/<[^>]*>/g, '')
    expect(drawn(createElement(Day, { on: '2027-01-01', form: 'date' })), zone).toBe('Friday, January 1')
    expect(drawn(createElement(Day, { on: '2026-12-28' })), zone).toBe('Today')
    expect(drawn(createElement(Day, { on: '2026-12-25' })), zone).toBe('Friday')
    expect(daysOver('2026-12-27', noon), zone).toBe(1)
    expect(when(noon, noon, 'line'), zone).toMatch(/^Today, 12:00\sPM$/)
    expect(when(noon - 3 * 24 * 60 * MINUTE, noon, 'at'), zone).toMatch(/^Friday at 12:00\sPM$/)
    expect(renderToStaticMarkup(createElement(When, { at: noon })), String(i)).toMatch(/title="December 28, 2026 at 12:00\sPM"/)
  }
})

test('a thousand times have one timer, and the last one out stops it', () => {
  vi.setSystemTime(now)
  const heard = vi.fn()
  const ends = Array.from({ length: 1000 }, (_, i) =>
    onClock(() => {
      heard(i)
    }),
  )
  expect(vi.getTimerCount()).toBe(1)
  expect(clockNow()).toBe(now)
  vi.advanceTimersByTime(10_000)
  expect(heard).toHaveBeenCalledTimes(1000)
  expect(clockNow()).toBe(now + 10_000)
  for (const end of ends) end()
  expect(vi.getTimerCount()).toBe(0)
  // Whoever looks later sees the time of then, not of when the timer ended.
  vi.setSystemTime(now + 99_000)
  expect(clockNow()).toBe(now + 99_000)
})

test('a day where there is little room: a short month, and the year only if it is far away', () => {
  expect(['2026-12-26', '2026-12-24', '2027-01-04', '2028-03-01'].map((day) => dayInWords(day, '2026-12-26', 'short'))).toEqual(['Dec 26', 'Dec 24', 'Jan 4', 'Mar 1, 2028'])
})
