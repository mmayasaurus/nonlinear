import { expect, test } from 'vitest'
import { later } from '../../parts/days.ts'
import type { CoursePoint } from '../../wire/CoursePoint.ts'
import { paceOf } from './pace.ts'

const today = '2026-12-16'
const some = (count: number) => Array.from({ length: count }, (_, i) => `TST-${String(i)}`)
/** The first day, whole weeks up to Sunday the 13th with so many that came and were done, and today. */
const course = (all: number, done: number, weeks: [came: number, went: number, rested?: boolean][]) => {
  const point = (day: string, came = 0, went = 0, rested = false): CoursePoint => ({ day, all, begun: 0, done, came: some(came), went: some(went), rested })
  const sundays = Array.from({ length: weeks.length + 1 }, (_, i) => later('2026-12-13', { days: (i - weeks.length) * 7 }))
  return { whole_weeks: weeks.filter(([, , rested]) => !rested).length, points: [...sundays.map((day, i) => {
    const [came, went, rested] = weeks[i - 1] ?? [0, 0]
    return point(day, came, went, rested)
  }), point(today, 9, 9)], begun_known_from: null, emptied: 0 }
}

test('a day is only named by whole weeks in which the project ran, by the quickest two and the slowest two', () => {
  // 12 are left. The pairs did 6, 4 and 3: 28 days at the quickest, and 56 at the slowest.
  expect(paceOf(course(20, 8, [[1, 4], [0, 2], [0, 2], [0, 1]]), 3, today)).toEqual({ weeks: 4, early: '2027-01-13', late: '2027-02-10' })
  // The two weeks that rested count for nothing, not even as a week.
  expect(paceOf(course(20, 8, [[0, 4], [0, 0, true], [0, 0, true], [0, 2]]), 2, today)).toEqual({ weeks: 2, early: '2027-01-13', late: '2027-01-13' })
  expect(paceOf(course(20, 8, [[0, 4], [0, 0, true], [0, 0, true], [0, 2]]), 3, today)).toEqual({ too_short: { weeks: 2 } })
  expect(paceOf(course(20, 8, [[0, 4], [0, 0], [0, 0]]), 3, today)).toMatchObject({ late: null })
  expect(paceOf(course(20, 8, [[3, 1], [0, 1], [0, 1]]), 3, today)).toMatchObject({ more_comes_than_goes: { weeks: 3 } })
  // Whoever wants ten weeks first gets a day after ten, by the last eight.
  const ten = Array.from({ length: 10 }, (): [number, number] => [0, 1])
  expect(paceOf(course(20, 10, ten), 10, today)).toMatchObject({ weeks: 8, early: '2027-02-24' })
  expect(paceOf({ ...course(20, 10, ten), whole_weeks: 26 }, 26, today)).toMatchObject({ weeks: 8, early: '2027-02-24' })
  // All the weeks that still show were a rest: older ones count for the wait, and give no pace.
  const rest = Array.from({ length: 8 }, (): [number, number, boolean] => [0, 0, true])
  expect(paceOf({ ...course(20, 10, rest), whole_weeks: 26 }, 26, today)).toEqual({ more_comes_than_goes: { weeks: 0, added: [], done: [] } })
  expect(paceOf(course(20, 10, ten), 11, today)).toEqual({ too_short: { weeks: 10 } })
  expect(paceOf(course(8, 8, []), 3, today)).toBe('nothing_left')
})
