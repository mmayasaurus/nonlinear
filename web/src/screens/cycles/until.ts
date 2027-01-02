import { daysTo, later, weekdayOf } from '../../parts/days.ts'
import type { Cycle } from '../../wire/Cycle.ts'

/** The calendar of the core ends here. */
const LAST = '9999-12-31'

type Planned = Pick<Cycle, 'number' | 'ends_on' | 'state'>
interface Length { weeks: number; weekday: number }

/** The last day of a plan with these settings, worked out as the core does it: a cycle that is there keeps its
    days unless the length or the start day changes, and then only the running one does. `null` if the calendar
    ends before that. Nothing while the cycles aren't known. */
export function plannedUntil(cycles: readonly Planned[], was: Length, to: Length & { ahead: number }): string | null | undefined {
  const open: Planned[] = []
  for (const one of cycles) {
    const last = open.at(-1)
    // Far ahead only those with issues are listed.
    if (one.state !== 'over' && (!last || one.number === last.number + 1)) open.push(one)
  }
  const [first] = open
  const last = open.at(-1)
  if (!first || !last) return undefined
  const isSame = was.weeks === to.weeks && was.weekday === to.weekday
  const there = isSame ? open[to.ahead] : undefined
  if (there) return there.ends_on
  const from = isSame ? last.ends_on : first.ends_on
  const missing = isSame ? to.ahead + 1 - open.length : to.ahead
  const short = (weekdayOf(later(from, { days: 1 })) - to.weekday + 7) % 7
  const days = to.weeks * 7 * missing - short
  return days >= daysTo(LAST, from) ? null : later(from, { days })
}
