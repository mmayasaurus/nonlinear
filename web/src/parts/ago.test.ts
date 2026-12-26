import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ago, lasting, when } from './ago.tsx'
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

test('which day it was, by the calendar and not by 24 hours', () => {
  // In the time of this computer, whichever that is.
  const today = new Date(2026, 11, 26, 0, 30).getTime()
  const at = (...when: [number, number, number, number, number]) => new Date(...when).getTime()
  expect(when(at(2026, 11, 26, 0, 5), today, 'time')).toMatch(/^12:05\sAM$/)
  expect(when(at(2026, 11, 26, 0, 5), today, 'day')).toBe('Today')
  expect(when(at(2026, 11, 25, 23, 55), today, 'time')).toBe('Yesterday')
  expect(when(at(2026, 11, 24, 23, 55), today, 'time')).toBe('Thursday')
  expect(when(at(2026, 11, 20, 0, 1), today, 'time')).toBe('Sunday')
  expect(when(at(2026, 11, 19, 23, 59), today, 'time')).toBe('December 19')
  expect(when(at(2025, 11, 19, 12, 0), today, 'time')).toBe('December 19, 2025')
  expect(when(at(2026, 11, 27, 12, 0), today, 'day')).toBe('Tomorrow')
  expect(when(at(2026, 11, 28, 12, 0), today, 'day')).toBe('December 28')
})

test('a day of 23 or 25 hours is one day', () => {
  // Summer time begins and ends on these days in many places. Elsewhere it is as easy.
  for (const [month, day] of [[2, 8], [2, 29], [9, 25], [10, 1]] as const) {
    const evening = new Date(2026, month, day, 23, 30).getTime()
    expect(when(evening, new Date(2026, month, day + 1, 0, 10).getTime(), 'day')).toBe('Yesterday')
  }
})

beforeEach(() => {
  vi.useFakeTimers()
})
afterEach(() => {
  vi.useRealTimers()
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
