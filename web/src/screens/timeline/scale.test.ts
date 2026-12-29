import { expect, test } from 'vitest'
import { later } from '../../parts/days.ts'
import { leftOf, monthsIn, PIXELS, shownIn, weeksIn, type Scale } from './scale.ts'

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
