import { afterEach, expect, test } from 'vitest'
import { away, dayAt, daysTo, endOfMonth, friday, inFull, lastShown, later, orderIn, weekBegins } from './days.ts'

const own = process.env['TZ']
afterEach(() => {
  if (own === undefined) delete process.env['TZ']
  else process.env['TZ'] = own
})

test('which day it is here at a time', () => {
  const at = Date.UTC(2026, 11, 26, 10, 30)
  for (const [zone, day] of Object.entries({
    'UTC': '2026-12-26',
    'America/Los_Angeles': '2026-12-26',
    'Pacific/Pago_Pago': '2026-12-25',
    'Pacific/Kiritimati': '2026-12-27',
  })) {
    process.env['TZ'] = zone
    expect(dayAt(at), zone).toBe(day)
  }
  process.env['TZ'] = 'Europe/Vienna'
  expect(dayAt(new Date(2026, 11, 26, 23, 59, 59, 999).getTime())).toBe('2026-12-26')
  expect(dayAt(new Date(2026, 11, 27).getTime())).toBe('2026-12-27')
})

test('how far away a day is', () => {
  const today = '2026-12-26'
  expect(away('2026-12-26', today)).toBe('today')
  expect(away('2026-12-27', today)).toBe('tomorrow')
  expect(away('2026-12-25', today)).toBe('yesterday')
  expect(away('2026-12-31', today)).toBe('in 5 days')
  expect(away('2026-12-24', today)).toBe('2 days ago')
  expect(away('2027-12-26', today)).toBe('in 365 days')
  // A change of the clock lies between.
  process.env['TZ'] = 'Europe/Vienna'
  expect(daysTo('2026-04-01', '2026-03-01')).toBe(31)
  expect(daysTo('2026-11-01', '2026-10-01')).toBe(31)
})

test('a day later, or a month, by the calendar', () => {
  expect(later('2026-12-26', { days: 1 })).toBe('2026-12-27')
  expect(later('2026-12-26', { weeks: 1 })).toBe('2027-01-02')
  expect(later('2026-12-26', { months: 3 })).toBe('2027-03-26')
  expect(later('2026-11-30', { months: 3 })).toBe('2027-02-28')
  expect(endOfMonth('2026-12-26')).toBe('2026-12-31')
  expect(endOfMonth('2028-02-01')).toBe('2028-02-29')
})

test('the end of the week is the next Friday, and on a Friday the day itself', () => {
  expect(friday('2026-12-26')).toBe('2027-01-01')
  expect(friday('2026-12-27')).toBe('2027-01-01')
  expect(friday('2026-12-31')).toBe('2027-01-01')
  expect(friday('2027-01-01')).toBe('2027-01-01')
  expect(friday('2027-01-02')).toBe('2027-01-08')
})

test('a day in full, for VoiceOver', () => {
  expect(inFull('2026-12-31')).toBe('Thursday, December 31, 2026')
})

test('what the region says about weeks and about days in numbers', () => {
  const knowsWeeks = 'getWeekInfo' in Intl.Locale.prototype
  const [month, day, dots] = [
    { isDayFirst: false, hasDots: false }, { isDayFirst: true, hasDots: false }, { isDayFirst: true, hasDots: true },
  ]
  for (const [region, begins, order] of [
    ['en-US', 'sun', month],
    ['en-AT', 'mon', dots],
    ['de-AT', 'mon', dots],
    ['en-GB', 'mon', day],
    ['en-CA', 'sun', month],
    ['ja-JP', 'sun', month],
    // There is no English for these, and without one it is American.
    ['en-EG', 'sat', day],
    ['en-TR', 'mon', undefined],
    ['en-VN', 'mon', day],
    ['en-PE', 'sun', day],
    // A system that knows weeks itself says Monday for Morocco, which is right: WebKit does,
    // and Node from 24 on. An older Node leaves it to the table of the date package, which
    // has no line for Morocco, and that means Sunday.
    ['en-MA', knowsWeeks ? 'mon' : 'sun', day],
    // It really is so there.
    ['en-PR', 'sun', month],
    ['en-PA', 'sun', month],
    ['en-PH', 'sun', month],
    // With dots, but the month first.
    ['en-KR', 'sun', month],
    // Somebody set it apart from the region.
    ['en-US-u-fw-mon', 'mon', month],
    // No region at all.
    ['en', 'sun', month],
  ] as const) {
    expect(weekBegins(region), region).toBe(begins)
    if (order) expect(orderIn(region), region).toEqual(order)
  }
  // Only the dots differ from one system to the next.
  expect(orderIn('en-TR').isDayFirst).toBe(true)
})

test('the last day of the six weeks that a month is shown with', () => {
  expect(lastShown('2026-12-01', 'en-US')).toBe('2027-01-09')
  expect(lastShown('2026-12-31', 'en-AT')).toBe('2027-01-10')
  // Four whole weeks, and two more.
  expect(lastShown('2026-02-10', 'en-US')).toBe('2026-03-14')
})
