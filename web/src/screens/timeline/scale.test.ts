import { expect, test } from 'vitest'
import { later } from '../../parts/days.ts'
import { cutsIn, headingsIn, leftOf, middleAt, monthsIn, monthsSaid, numbersIn, PIXELS, railMiddleAt, railMiddleBy, railOf, shownIn, turned, weeksIn, type Scale } from './scale.ts'

const scale = (zoom: keyof typeof PIXELS, middle = '2027-01-15', width = 860): Scale => ({ middle, width, pixels: PIXELS[zoom] })

test('a day is 32, 10 or 4 pixels wide, and the day in the middle stays there on a change', () => {
  for (const [zoom, pixels] of [['week', 32], ['month', 10], ['quarter', 4]] as const) {
    const now = scale(zoom)
    expect(leftOf('2027-01-15', now) + pixels / 2, zoom).toBe(430)
    expect(leftOf('2027-01-16', now) - leftOf('2027-01-15', now), zoom).toBe(pixels)
  }
})

test('all days that can be seen are in, also in part, over the end of a year and where the clocks change', () => {
  for (const middle of ['2027-01-01', '2026-03-29', '2026-10-25', '2028-02-29']) {
    const now = scale('month', middle)
    const { first, last } = shownIn(now)
    expect(leftOf(first, now)).toBeLessThanOrEqual(0)
    expect(leftOf(later(first, { days: 1 }), now)).toBeGreaterThan(0)
    expect(leftOf(last, now)).toBeLessThan(860)
    expect(leftOf(later(last, { days: 1 }), now)).toBeGreaterThanOrEqual(860)
  }
})

test('weeks begin as in the region', () => {
  const [sun, mon] = [weeksIn(scale('month', '2026-12-26', 300), 'sun'), weeksIn(scale('month', '2026-12-26', 300), 'mon')]
  expect(sun).toEqual(['2026-12-13', '2026-12-20', '2026-12-27', '2027-01-03', '2027-01-10'])
  expect(mon).toEqual(['2026-12-14', '2026-12-21', '2026-12-28', '2027-01-04'])
})

test('the months, the first one with its year, and with what is seen of it', () => {
  expect(monthsIn(scale('month')).map(({ words }) => words)).toEqual(['December 2026', 'January', 'February'])
  expect(monthsIn(scale('month', '2026-12-10', 200)).map(({ words }) => words)).toEqual(['December 2026'])
})

test('a first month with room for its name but not for its year: the next one says the year', () => {
  // From December 8 on, with 4 pixels for a day.
  const now = scale('quarter', '2027-03-19', 819)
  expect(monthsIn(now).map(({ words }) => words)).toEqual(['December', 'January 2027', 'February', 'March', 'April', 'May', 'June'])
  expect(monthsSaid(now)).toBe('December to June')
  expect(monthsSaid(scale('week', '2026-12-16', 600))).toBe('December 2026')
})

test('in the zoom of weeks each week has its first day as a name, each day its number, and a line stands between the weeks', () => {
  const now = scale('week', '2026-12-18', 819)
  expect(shownIn(now)).toEqual({ first: '2026-12-05', last: '2026-12-31' })
  expect(headingsIn(now, 'week', 'sun').map(({ words }) => words)).toEqual(['December 6', 'December 13', 'December 20', 'December 27'])
  expect(headingsIn(now, 'week', 'fri').map(({ words }) => words)).toEqual(['December 6', 'December 11', 'December 18', 'December 25'])
  expect(numbersIn(now, 'week', 'sun').at(0)).toBe('2026-12-06')
  expect(numbersIn(now, 'week', 'sun')).toHaveLength(26)
  expect(cutsIn(now, 'week', 'sun')).toEqual(['2026-12-06', '2026-12-13', '2026-12-20', '2026-12-27'])
})

test('in the zoom of quarters only the months have names and lines', () => {
  const now = scale('quarter', '2027-03-12', 819)
  expect(numbersIn(now, 'quarter', 'sun')).toEqual([])
  expect(cutsIn(now, 'quarter', 'sun')).toEqual(['2026-12-01', '2027-01-01', '2027-02-01', '2027-03-01', '2027-04-01', '2027-05-01', '2027-06-01'])
})

test('at first today stands further to the left the longer the time is, and never out of sight', () => {
  for (const width of [406, 819, 1600]) {
    const share = (['week', 'month', 'quarter'] as const).map((zoom) => leftOf('2026-12-16', { width, pixels: PIXELS[zoom], middle: middleAt('2026-12-16', zoom, width) }) / width)
    expect([...share].sort((a, b) => b - a)).toEqual(share)
    expect(Math.min(...share)).toBeGreaterThan(0.05)
    expect(Math.max(...share)).toBeLessThan(0.5)
  }
})

test('a step goes by a week, a month or a quarter, over the end of the year too', () => {
  expect([turned('2026-12-28', 'week', 1), turned('2026-12-28', 'month', 1), turned('2026-12-28', 'quarter', 1)]).toEqual(['2027-01-04', '2027-01-28', '2027-03-28'])
  expect([turned('2027-01-02', 'week', -1), turned('2027-01-02', 'month', -1), turned('2027-01-02', 'quarter', -1)]).toEqual(['2026-12-26', '2026-12-02', '2026-10-02'])
})

test('the horizontal rail spans all bars with padding and clamps track jumps and thumb drags', () => {
  const spans = [{ from: '2026-12-01', to: '2026-12-05' }, { from: '2027-01-20', to: '2027-02-09' }]
  const rail = railOf(spans, '2026-12-26', scale('week', '2026-12-27', 800), 'week')
  expect([rail.startLabel, rail.endLabel]).toEqual(['Nov', 'Mar'])
  expect(rail.size).toBeGreaterThan(0.1)
  expect(rail.size).toBeLessThan(0.5)
  expect(railMiddleAt(rail, 0)).toBe(rail.minMiddle)
  expect(railMiddleAt(rail, 1)).toBe(rail.maxMiddle)
  expect(railMiddleBy(rail, '2026-12-27', -9999, 500)).toBe(rail.minMiddle)
  expect(railMiddleBy(rail, '2026-12-27', 9999, 500)).toBe(rail.maxMiddle)
})
