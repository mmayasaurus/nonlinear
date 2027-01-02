import { dayInWords } from '../../parts/ago.tsx'
import { daysTo, later, sunday } from '../../parts/days.ts'
import type { GraphColumn, GraphLine } from '../../parts/graph.tsx'
import { number } from '../../parts/number.ts'
import type { Flow, NoPace, Pace, Sum, Which } from './made-of.ts'
import { both } from './words.ts'

/** In what the work is counted. */
export type Measure = 'issues' | 'points'

const much = (sum: Sum | null, measure: Measure) => (sum === null ? null : sum[measure])
/** Points can be halves. */
const plus = (one: number | null, other: number | null) => (one === null || other === null ? null : one + other)

/** The lines of the graph, the highest first. What has begun stands on what is done. */
export function lines({ points }: Flow, measure: Measure): GraphLine<Which>[] {
  const now = points.at(-1)
  const of = (sum: (point: Flow['points'][number]) => Sum | null) => points.map((point) => much(sum(point), measure))
  const [all, begun, done] = [of((point) => point.all), of((point) => point.begun), of((point) => point.done)]
  return [
    { id: 'all', name: 'in all', high: all, says: now ? now.all[measure] : null },
    { id: 'begun', name: 'begun', high: begun.map((one, i) => plus(one, done[i] ?? null)), says: now ? much(now.begun, measure) : null },
    { id: 'done', name: 'done', high: done, says: now ? now.done[measure] : null },
  ]
}

/** The same numbers for the table, and what is left: neither begun nor done. */
export function columns({ points }: Flow, measure: Measure): GraphColumn<Which>[] {
  const of = (say: (point: Flow['points'][number]) => number | null) => points.map(say)
  return [
    { id: 'all', name: 'in all', at: of(({ all }) => all[measure]) },
    { id: 'begun', name: 'begun', at: of(({ begun }) => much(begun, measure)) },
    { id: 'done', name: 'done', at: of(({ done }) => done[measure]) },
    { id: 'not_begun', name: 'not begun', at: of(({ all, begun, done }) => (begun === null ? null : all[measure] - begun[measure] - done[measure])) },
  ]
}

/** What the sentence about the end goes by. */
export interface Around {
  today: string
  /** The first day of what is counted. */
  first: string
  /** So many whole weeks it takes before a day is named. */
  needs: number
  /** So many issues are in it now. */
  all: number
}

/** The first day on which enough whole weeks have gone by, if none of them is left out from now on. A week ends with
    its Sunday, and counts from the day after that. The days before the first Sunday are no whole week. */
export function readOn({ first, needs, today }: Pick<Around, 'first' | 'needs' | 'today'>, weeks: number): string {
  const begins = [sunday(first), later(sunday(today), { weeks: -1 })].sort().at(-1) ?? today
  return later(begins, { weeks: Math.max(1, needs - weeks), days: 1 })
}

const were = (count: number) => `${number(count)} ${count === 1 ? 'was' : 'were'}`
const weeksOf = (count: number) => (count === 1 ? 'week' : `${number(count)} weeks`)

/** The sentence about when it is finished, or why nobody can say. `strong` is the answer, and
    stands out. A day on which it ends is only ever in there. */
export function whenFinished(pace: Pace | NoPace, around: Around): { before: string; strong: string; after: string } {
  const { today, needs, all } = around
  const none = (strong: string, after = '') => ({ before: '', strong, after })
  if (pace === 'nothing_left') return all === 0 ? none('No issues left.') : none('All issues are done.')
  if ('too_short' in pace) {
    const { weeks } = pace.too_short
    if (needs - weeks > Math.floor(daysTo('9999-12-31', today) / 7) - 1) {
      return none('It’s too early to estimate a finish date.', ` Full weeks of data so far: ${number(weeks)} of ${number(needs)}.`)
    }
    const from = readOn(around, weeks)
    const away = daysTo(from, today)
    const day = away === 1 ? 'tomorrow' : dayInWords(from, today, away < 7 ? 'date' : 'plain').replace(away < 7 ? /,.*/ : '', '')
    return none('It’s too early to estimate a finish date.', ` Estimates need ${number(needs)} full ${needs === 1 ? 'week' : 'weeks'} of data. So far, ${number(weeks)} of ${number(needs)}. Check again ${away === 1 ? day : `on ${day}`}.`)
  }
  if ('more_comes_than_goes' in pace) {
    const { weeks, added, done } = pace.more_comes_than_goes
    if (weeks === 0) return none('There aren’t any recent full weeks of work to base an estimate on.')
    if (added.length === 0 && done.length === 0) return none(`Nothing was added or finished in the last ${weeksOf(weeks)}.`)
    const said = `In the last ${weeksOf(weeks)}, ${number(added.length)} ${added.length === 1 ? 'issue was' : 'issues were'} added and ${were(done.length)} finished.`
    return none(added.length === done.length ? 'Work is added as fast as it’s completed.' : 'Work is added faster than it’s completed.', ` ${said} At this rate, the work won’t finish.`)
  }
  const before = `At the pace of the last ${weeksOf(pace.weeks)}, the project could finish `
  if (pace.late === null) return { before, strong: `on ${dayInWords(pace.early, today, 'plain')} at the earliest`, after: '. Some periods had no completed work, so there’s no latest estimate.' }
  const [early, late] = both(pace.early, pace.late, today)
  if (pace.late === pace.early) return { before, strong: `around ${early}`, after: '.' }
  return { before, strong: `between ${early} and ${late}`, after: '.' }
}
