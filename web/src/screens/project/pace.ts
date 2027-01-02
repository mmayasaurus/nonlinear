import type { ProjectCourse } from '../../wire/ProjectCourse.ts'
import { daysTo, later } from '../../parts/days.ts'
import type { Flow, NoPace, Pace, Sum } from '../planning/made-of.ts'

/** Estimates aren't counted yet, so there are no points. */
const sum = (issues: number): Sum => ({ issues, points: 0, without: 0 })

export const flowOf = ({ points, begun_known_from, emptied }: ProjectCourse): Flow => ({
  points: points.map(({ day, all, begun, done }) => ({ day, all: sum(all), begun: begun === null ? null : sum(begun), done: sum(done) })),
  begun_known_from,
  emptied,
})

/** It goes by the last eight whole weeks at most. */
const WEEKS = 8

/** When all is done if it goes on like the last weeks: by the quickest two weeks in a row, and by the slowest.
    A week in which the project didn't run is left out. `needs`: so many whole weeks it takes. */
export function paceOf({ points, whole_weeks }: ProjectCourse, needs: number, today: string): Pace | NoPace {
  const now = points.at(-1)
  const left = now ? now.all - now.done : 0
  if (left === 0) return 'nothing_left'
  const whole = points.filter((point, i) => {
    const before = points[i - 1]
    return before && point !== now && daysTo(point.day, before.day) === 7 && !point.rested
  })
  if (whole_weeks < Math.max(1, needs)) return { too_short: { weeks: whole_weeks } }
  if (!whole.length) return { more_comes_than_goes: { weeks: 0, added: [], done: [] } }
  const weeks = whole.slice(-WEEKS)
  const [added, done] = [weeks.flatMap(({ came }) => came), weeks.flatMap(({ went }) => went)]
  if (added.length >= done.length) return { more_comes_than_goes: { weeks: weeks.length, added, done } }
  const pairs = weeks.slice(1).map(({ went }, i) => went.length + (weeks[i]?.went.length ?? 0))
  // With one week alone, two of them go like it twice.
  const all = pairs.length > 0 ? pairs : [done.length * 2]
  const ends = (inTwoWeeks: number) => later(today, { days: Math.ceil((left * 14) / inTwoWeeks) })
  const slowest = Math.min(...all)
  return { weeks: weeks.length, early: ends(Math.max(...all)), late: slowest === 0 ? null : ends(slowest) }
}
