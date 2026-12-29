import { dayInWords } from '../../parts/ago.tsx'
import type { GraphColumn, GraphLine } from '../../parts/graph.tsx'
import type { Flow, NoPace, Pace, Sum, Which } from './made-of.ts'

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

const weeks = (count: number) => `${count === 0 ? 'not one' : `only ${String(count)}`} whole ${count > 1 ? 'weeks have' : 'week has'} gone by`
const round = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 1 })

/** The sentence about when it is finished. Only `day` names a day. It is empty if there is none
    to name, and then the sentence says why. */
export function whenFinished(pace: Pace | NoPace, today: string): { before: string; day: string; after: string } {
  const none = (before: string) => ({ before, day: '', after: '' })
  if (pace === 'nothing_left') return none('Everything in it is done.')
  if ('too_short' in pace) return none(`It is too early to say when it is finished: ${weeks(pace.too_short.weeks)}.`)
  if ('more_comes_than_goes' in pace) {
    const { in_, out } = pace.more_comes_than_goes
    return none(`More is added than gets done: ${round(in_)} ${in_ === 1 ? 'issue a week comes' : 'issues a week come'} in, and ${round(out)} ${out === 1 ? 'is' : 'are'} finished. So nobody can say when it ends.`)
  }
  const before = `If it goes on like the last ${String(pace.weeks)} weeks, it is finished `
  const early = dayInWords(pace.early, today, 'plain')
  if (pace.late === null) return { before, day: `on ${early} at the earliest`, after: '. In the slowest two of them nothing got done, so there is no latest day.' }
  if (pace.late === pace.early) return { before, day: `around ${early}`, after: '.' }
  return { before, day: `between ${early} and ${dayInWords(pace.late, today, 'plain')}`, after: '.' }
}
