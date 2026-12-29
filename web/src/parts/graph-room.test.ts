import { expect, test } from 'vitest'
import { apart, bandAt, datesBelow, placeOf, steps } from './graph-room.ts'

test('there are two or three lines behind it, at round numbers', () => {
  expect(steps(44)).toEqual([0, 20, 40])
  expect(steps(20)).toEqual([0, 10, 20])
  expect(steps(5)).toEqual([0, 2, 4])
  expect(steps(1)).toEqual([0, 1])
  expect(steps(1234)).toEqual([0, 500, 1000])
  // Nothing at all is still a graph.
  expect(steps(0)).toEqual([0, 1])
  for (let most = 1; most < 3000; most++) {
    const all = steps(most)
    expect(all.length, String(most)).toBeGreaterThanOrEqual(2)
    expect(all.length, String(most)).toBeLessThanOrEqual(3)
    expect(all.at(-1), String(most)).toBeLessThanOrEqual(most)
  }
})

test('a day has its place by the calendar, and not by how many there are', () => {
  const days = ['2026-12-07', '2026-12-08', '2026-12-16']
  expect(days.map((day) => placeOf(day, days))).toEqual([0, 1 / 9, 1])
  // With room until a later day.
  expect(placeOf('2026-12-16', days, '2026-12-25')).toBe(0.5)
  expect(placeOf('2026-12-07', ['2026-12-07'])).toBe(1)
  // Over a night with 23 or 25 hours too.
  expect(placeOf('2026-03-29', ['2026-03-28', '2026-03-30'])).toBe(0.5)
})

test('the first and the last day are named, some between them, and none lies over another', () => {
  const weeks = ['2026-10-19', '2026-10-25', '2026-11-01', '2026-11-08', '2026-11-15', '2026-11-22', '2026-11-29', '2026-12-06', '2026-12-13', '2026-12-16']
  expect(datesBelow(weeks)).toEqual(['2026-10-19', '2026-11-02', '2026-11-16', '2026-11-30', '2026-12-16'])
  expect(datesBelow(['2026-12-07', '2026-12-16'], '2026-12-20')).toEqual(['2026-12-07', '2026-12-16', '2026-12-20'])
  // On the second day there is no room for its name beside that of the first.
  expect(datesBelow(['2026-12-07', '2026-12-08'], '2026-12-20')).toEqual(['2026-12-08', '2026-12-20'])
  expect(datesBelow(['2026-12-07', '2026-12-19'], '2026-12-20')).toEqual(['2026-12-07', '2026-12-19'])
  expect(datesBelow(['2026-12-07'])).toEqual(['2026-12-07'])
  expect(datesBelow([])).toEqual([])
  // Years long, and still only a few.
  const far = datesBelow(['2020-01-01', '2026-12-16'])
  expect(far.length).toBeGreaterThanOrEqual(3)
  expect(far.length).toBeLessThanOrEqual(6)
})

test('names keep away from each other, stay in their order, and move as little as they can', () => {
  expect(apart([200, 120, 40], 18, 300)).toEqual([200, 120, 40])
  // All at the bottom, as on the first day.
  expect(apart([20, 0, 0], 18, 300)).toEqual([36, 18, 0])
  // And all at the top.
  expect(apart([300, 299, 298], 18, 300)).toEqual([300, 282, 264])
  const [a = 0, b = 0, c = 0] = apart([100, 99, 98], 18, 300)
  expect([a - b, b - c]).toEqual([18, 18])
  expect(b).toBe(99)
})

test('a press goes to the lowest line that isn’t below it', () => {
  const lines = [{ id: 'all', high: [44] }, { id: 'begun', high: [33] }, { id: 'done', high: [27] }]
  expect([5, 27, 30, 40, 48].map((n) => bandAt(lines, 0, n))).toEqual(['done', 'done', 'begun', 'all', 'all'])
  // What isn't known can't be pressed.
  expect(bandAt([{ id: 'all', high: [44] }, { id: 'begun', high: [null] }, { id: 'done', high: [27] }], 0, 30)).toBe('all')
  // Nothing is begun on that day, so its line lies on the one for what is done. The press is on what is done.
  const same = [
    { id: 'all', high: [10] },
    { id: 'begun', high: [5] },
    { id: 'done', high: [5] },
  ]
  expect([2, 5, 7, 12].map((n) => bandAt(same, 0, n))).toEqual(['done', 'done', 'all', 'all'])
  const over = same.map(({ id }) => ({ id, high: [10] }))
  expect([4, 10].map((n) => bandAt(over, 0, n))).toEqual(['done', 'done'])
})
