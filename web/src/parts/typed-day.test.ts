import { CalendarDate, parseDate } from '@internationalized/date'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { typedDay } from './typed-day.ts'

// A Saturday.
const today = '2026-12-26'
const dayFirst = { isDayFirst: true, hasDots: false }

const understood: Record<string, string> = {
  // The three that the line itself names.
  'Friday': '2027-01-01',
  'Jan 3': '2027-01-03',
  'in 2 weeks': '2027-01-09',
  // By name.
  'today': '2026-12-26',
  'Tomorrow': '2026-12-27',
  'tmr': '2026-12-27',
  'tmrw': '2026-12-27',
  'day after tomorrow': '2026-12-28',
  'the day after tomorrow': '2026-12-28',
  'yesterday': '2026-12-25',
  'sat': '2026-12-26',
  'sun': '2026-12-27',
  'tues': '2026-12-29',
  'Mon.': '2026-12-28',
  'this friday': '2027-01-01',
  'on friday': '2027-01-01',
  'next friday': '2027-01-01',
  // In the week after this one, and weeks begin on Monday here.
  'next sunday': '2027-01-03',
  // So long from now, or ago.
  '2 weeks': '2027-01-09',
  '2w': '2027-01-09',
  '3d': '2026-12-29',
  'in a week': '2027-01-02',
  'in two weeks': '2027-01-09',
  'next week': '2027-01-02',
  '2 weeks ago': '2026-12-12',
  'in 1 month': '2027-01-26',
  'in 3 months': '2027-03-26',
  'next month': '2027-01-26',
  '2 months ago': '2026-10-26',
  'in 1 year': '2027-12-26',
  'a week from now': '2027-01-02',
  '2 weeks from today': '2027-01-09',
  'a couple of weeks': '2027-01-09',
  'in a couple of days': '2026-12-28',
  'a couple of months': '2027-02-26',
  // The end of something.
  'end of the week': '2027-01-01',
  'end of week': '2027-01-01',
  'end of this week': '2027-01-01',
  'end of the month': '2026-12-31',
  'end of next month': '2027-01-31',
  'end of the year': '2026-12-31',
  'end of january': '2027-01-31',
  'end of feb 2028': '2028-02-29',
  // A day of a month.
  'jan 3rd': '2027-01-03',
  'January 3': '2027-01-03',
  '3 January': '2027-01-03',
  '3jan': '2027-01-03',
  'jan 3 2029': '2029-01-03',
  'Jan 3, 2029': '2029-01-03',
  'jan 3,2029': '2029-01-03',
  'on jan 3': '2027-01-03',
  'on Sunday, January 3': '2027-01-03',
  'january first': '2027-01-01',
  'first of january': '2027-01-01',
  'Jan first, 2029': '2029-01-01',
  'december 26': '2026-12-26',
  'dec 25': '2027-12-25',
  // The next one that there is.
  'feb 29': '2028-02-29',
  'dec 25 2020': '2020-12-25',
  'Sunday, January 3': '2027-01-03',
  'fri jan 1': '2027-01-01',
  '  Jan 3 ': '2027-01-03',
  // In numbers, the month first.
  '3/4': '2027-03-04',
  '3/4/27': '2027-03-04',
  '3/4/2027': '2027-03-04',
  '12/27': '2026-12-27',
  '3.4.2027': '2027-03-04',
  '2027-03-04': '2027-03-04',
  '2027/3/4': '2027-03-04',
}

test.each(Object.entries(understood))('understands “%s”', (text, day) => {
  expect(typedDay(text, { today })).toBe(day)
  expect(typedDay(text.toUpperCase(), { today })).toBe(day)
})

test.each([
  '', ' ', 'when it’s done', 'soon', 'f', 'in', '2', '28', 'no date',
  // Something is left over.
  'in 2 weeks please', 'before Friday', 'a week from friday', 'mid january',
  // The library takes these, but for another day than the one that is meant.
  'today+3', 'today +3', 'tomorrow+1', 'friday+7', 'jan 3 +7', 'jan 3 -7', 'friday + 1 week', 'friday - 1 week',
  '1 week after friday', '2 days before friday', '1 week after dec 28', '2 weeks after jan 3', 'friday in 2 weeks',
  'last friday', 'past monday', 'friday last week', 'monday past', 'last week', 'last month', 'friday next week',
  '1 month 1 day', '1 month and 1 week', '1 year 2 months', 'end of next week', 'half a year', '1.5 weeks', '2 mon',
  '08 weeks', '3of jan',
  // Of these there is only one form each, or they have no one day.
  'first', 'first january', 'january second', 'second of january', 'the first of january', 'couple of weeks', 'a couple weeks',
  'a couple of years', 'a couple of week', 'a few days', 'weekend', 'about 2 weeks', 'on', 'on 3/4', 'on next friday',
  'on tomorrow', 'on 2027-01-03', 'day before yesterday', 'day after', 'day after friday', '2 days after tomorrow', 'a week from tomorrow', 'in 2 weeks from today', 'days after tomorrow', 'day before tomorrow',
  // Digits are never turned around until they fit.
  '2027-13-03', '27-01-03', 'jan 3 12', '24/12', '24/12/2027', '24.12.2027', '3-4', '3/4-27',
  // A month, a year or a length alone isn't a day.
  'January', 'may', 'may 2027', '9/2027', '2027', 'this month', 'jan 45', 'jan 32',
  // No such day.
  'feb 29 2027', 'feb 30', '2/30', '13/13', '2027-02-30', 'monday jan 3',
  // A time isn't kept, so it isn't dropped without a word either.
  'friday 5pm', 'tomorrow at noon', '17:00', 'noon', 'now', 'tonight', 'this morning', 'monday morning', 'in 3 hours',
  // More than one day.
  'friday to sunday', 'jan 3 - jan 5', 'jan 3, jan 5',
  // Beyond what can be kept.
  'in 9000 years', '99999999 years',
])('doesn’t take “%s” for a day', (text) => {
  expect(typedDay(text, { today })).toBeUndefined()
  if (!/^24/.test(text)) expect(typedDay(text, { today, order: dayFirst })).toBeUndefined()
})

test('days in numbers have the order of the region, and nothing else has', () => {
  const read = (text: string) => typedDay(text, { today, order: dayFirst })
  expect(read('3/4')).toBe('2027-04-03')
  expect(read('3/4/27')).toBe('2027-04-03')
  expect(read('3.4.2027')).toBe('2027-04-03')
  expect(read('3-4-2027')).toBe('2027-04-03')
  expect(read('24/12')).toBe('2027-12-24')
  expect(read('12/24')).toBeUndefined()
  expect(read('wed 3/3')).toBe('2027-03-03')
  expect(read('sat 3/4')).toBe('2027-04-03')
  expect(read('2027-03-04')).toBe('2027-03-04')
  for (const [text, day] of Object.entries(understood)) {
    if (!/^\d{1,2}[/.]/.test(text)) expect(read(text), text).toBe(day)
  }
})

test('with dots a day needs no year where days are written with dots', () => {
  const read = (text: string) => typedDay(text, { today, order: { isDayFirst: true, hasDots: true } })
  expect(read('24.12.')).toBe('2027-12-24')
  expect(read('24.12')).toBe('2027-12-24')
  expect(read('3.4')).toBe('2027-04-03')
  expect(read('sat 3.4.')).toBe('2027-04-03')
  expect(read('24.12.27')).toBe('2027-12-24')
  expect(read('24.12.2027')).toBe('2027-12-24')
  expect(read('3/4')).toBe('2027-04-03')
  for (const no of ['24.12.2027.', '24/12.', '12.24.', '3.', '3.4.5.6']) expect(read(no), no).toBeUndefined()
  // Elsewhere it could be any number.
  expect(typedDay('3.4', { today, order: dayFirst })).toBeUndefined()
  expect(typedDay('24.12.', { today, order: dayFirst })).toBeUndefined()
})

test('the end of a month is the last day that it has in that year', () => {
  expect(typedDay('end of february', { today: '2027-05-12' })).toBe('2028-02-29')
  expect(typedDay('end of february', { today: '2026-05-12' })).toBe('2027-02-28')
  expect(typedDay('end of february', { today: '2028-02-29' })).toBe('2028-02-29')
  expect(typedDay('end of next month', { today: '2028-01-31' })).toBe('2028-02-29')
  expect(typedDay('end of the week', { today: '2027-01-01' })).toBe('2027-01-01')
})

test('a day without its year is the first one from a given day on', () => {
  // The end of a project that begins in March.
  expect(typedDay('feb 1', { today, since: '2027-03-01' })).toBe('2028-02-01')
  expect(typedDay('mar 1', { today, since: '2027-03-01' })).toBe('2027-03-01')
  // A project may have begun already.
  expect(typedDay('dec 1', { today, since: '2026-07-01' })).toBe('2026-12-01')
  expect(typedDay('Tuesday, December 1', { today, since: '2026-07-01' })).toBe('2026-12-01')
  expect(typedDay('end of february', { today, since: '2027-03-01' })).toBe('2028-02-29')
  // Whoever says the year means it.
  expect(typedDay('feb 1 2027', { today, since: '2027-03-01' })).toBe('2027-02-01')
  expect(typedDay('2 weeks', { today, since: '2027-03-01' })).toBe('2027-01-09')
  expect(typedDay('feb 29', { today: '2027-12-26' })).toBe('2028-02-29')
  expect(typedDay('feb 29', { today: '2096-01-01', since: '2096-03-01' })).toBe('2104-02-29')
  // There is no day after the last one that can be kept.
  expect(typedDay('jan 1', { today, since: '9999-12-31' })).toBeUndefined()
})

test('a month later is never two months later', () => {
  expect(typedDay('in 1 month', { today: '2027-01-31' })).toBe('2027-02-28')
  expect(typedDay('next month', { today: '2028-01-30' })).toBe('2028-02-29')
  expect(typedDay('in 3 months', { today: '2026-11-30' })).toBe('2027-02-28')
  expect(typedDay('in 1 year', { today: '2028-02-29' })).toBe('2029-02-28')
})

describe.each(['UTC', 'America/Los_Angeles', 'America/Sao_Paulo', 'Asia/Beirut', 'Pacific/Kiritimati', 'Australia/Lord_Howe'])(
  'in %s',
  (zone) => {
    const own = process.env['TZ']
    beforeEach(() => {
      process.env['TZ'] = zone
    })
    afterEach(() => {
      if (own === undefined) delete process.env['TZ']
      else process.env['TZ'] = own
    })

    test('no change of the clock moves a day, all year round', () => {
      expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone)
      const first = new CalendarDate(2026, 1, 1)
      for (let i = 0; i < 366; i++) {
        const day = first.add({ days: i })
        const on = day.toString()
        const read = (text: string) => typedDay(text, { today: on })
        expect(read('today'), on).toBe(on)
        expect(read('tomorrow'), on).toBe(day.add({ days: 1 }).toString())
        expect(read('in 2 weeks'), on).toBe(day.add({ weeks: 2 }).toString())
        expect(read('in 200 days'), on).toBe(day.add({ days: 200 }).toString())
        expect(read('in 1 month'), on).toBe(day.add({ months: 1 }).toString())
        expect(read('in 3 months'), on).toBe(day.add({ months: 3 }).toString())
        const friday = parseDate(read('friday') ?? '')
        expect(friday.compare(day), on).toBeGreaterThanOrEqual(0)
        expect(friday.compare(day), on).toBeLessThan(7)
        expect(friday.toDate('UTC').getUTCDay(), on).toBe(5)
      }
    })
  },
)
