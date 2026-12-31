import { dayInWords } from '../../parts/ago.tsx'
import { away, daysTo } from '../../parts/days.ts'
import { number } from '../../parts/number.ts'
import type { DueBy, Facts, Health, HealthSaid, Milestone, PlannedProject, UpdateEvery } from './made-of.ts'

// What the pages of planning say about days and numbers.

const months = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' })
const parts = ['first', 'second', 'third', 'last'] as const
export const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1)

/** Inside a sentence, with its little word: "on January 29", "in March", "in the first quarter of
    2027". Nothing if it isn't a day. */
function within(on: string, by: DueBy, today: string): { little: string; words: string } | undefined {
  const plain = dayInWords(on, today, 'plain')
  if (plain === '') return undefined
  const [year = '', month = ''] = on.split('-')
  const at = Number(month) - 1
  switch (by) {
    case 'day': return { little: 'on', words: plain }
    case 'month': return { little: 'in', words: `${monthOf(on)}${plain.endsWith(year) ? ` ${year}` : ''}` }
    case 'quarter': return { little: 'in the', words: `${parts[Math.floor(at / 3)] ?? ''} quarter of ${year}` }
    case 'half': return { little: 'in the', words: `${at < 6 ? 'first' : 'second'} half of ${year}` }
    case 'year': return { little: 'some time in', words: year }
  }
}

/** Alone, as in a column: "January 29", "In March", "First quarter of 2027". */
export function dueWords(on: string, by: DueBy, today: string): string {
  const one = within(on, by, today)
  if (!one) return ''
  return capital(by === 'day' || by === 'quarter' || by === 'half' ? one.words : `${one.little} ${one.words}`)
}

/** All that is in it is done. One without issues is finished only if it was before they went: nothing was
    done in it otherwise. */
export const isFinished = ({ all, done, finished_on }: Pick<Milestone, 'all' | 'done' | 'finished_on'>) => (all === 0 ? finished_on !== null : done >= all)

/** A project that is over holds nobody back any more, and waits for nobody. */
export const isOver = ({ project: { state } }: { project: Pick<PlannedProject['project'], 'state'> }) => state === 'completed' || state === 'canceled'
/** One that was canceled is counted nowhere. */
export const isCanceled = ({ project: { state } }: { project: Pick<PlannedProject['project'], 'state'> }) => state === 'canceled'

/** What stands below the name of a milestone. */
export function stepWords(step: Milestone, today: string): string {
  if (isFinished(step)) return step.finished_on === null ? 'Finished' : `Finished ${near(step.finished_on, today)}`
  const { due_on, due_by } = step
  const one = due_on === null ? undefined : within(due_on, due_by, today)
  if (due_on === null || !one) return 'No date'
  const days = daysTo(due_on, today)
  if (days < 0) return `Was due ${due_by === 'day' ? near(due_on, today) : `${due_by === 'year' ? 'in' : one.little} ${one.words}`}`
  if (due_by !== 'day') return dueWords(due_on, due_by, today)
  return `Until ${days <= 1 ? away(due_on, today) : days < 7 ? dayInWords(due_on, today, 'date') : one.words}`
}

/** "on December 4", "yesterday", "today" */
function near(on: string, today: string): string {
  return Math.abs(daysTo(on, today)) <= 1 ? away(on, today) : `on ${dayInWords(on, today, 'plain')}`
}

/** Two days that belong together. If one of them says its year, the other does too. */
export function both(from: string, to: string, today: string): [string, string] {
  const [begin, end] = [from, to].map((day) => dayInWords(day, today, 'plain')) as [string, string]
  const hasYear = (words: string) => /, \d+$/.test(words)
  if (hasYear(begin) === hasYear(end)) return [begin, end]
  return hasYear(end) ? [`${begin}, ${from.slice(0, 4)}`, end] : [begin, `${end}, ${to.slice(0, 4)}`]
}

/** "December 7 to 20" */
export function range(from: string, to: string, today: string): string {
  const [begin, end] = both(from, to, today)
  if (from === to) return begin
  return from.slice(0, 7) === to.slice(0, 7) ? `${begin.replace(/, \d+$/, '')} to ${end.replace(/^\w+ /, '')}` : `${begin} to ${end}`
}

export function daysLeft(days: number): string {
  if (days < 0) return 'over'
  return days === 0 ? 'ends today' : `${String(days)} ${days === 1 ? 'day' : 'days'} left`
}

/** The month of a day by its name: "January". */
export const monthOf = (day: string) => months.format(new Date(`${day}T12:00Z`))

/** "on January 29", "in March", "in the first quarter of 2027" */
export function whenIn(on: string, by: DueBy, today: string): string {
  const one = within(on, by, today)
  return one ? `${one.little} ${one.words}` : ''
}

/** The milestones whose day has gone by, and that aren't finished. */
export function lateSteps(steps: readonly Milestone[], today: string): Milestone[] {
  return steps.filter((step) => !isFinished(step) && step.due_on !== null && daysTo(step.due_on, today) < 0)
}

/** What stands behind the name of such a milestone: "was due on Friday, and 4 of its 16 issues are still
    open." `date`: for a text that is read on another day. */
export function lateWords({ due_on, due_by, all, done }: Pick<Milestone, 'due_on' | 'due_by' | 'all' | 'done'>, today: string, form: 'near' | 'date' = 'near'): string {
  const day = dayInWords(due_on ?? '', today, 'on')
  const soon = day === 'yesterday' ? day : `on ${day}`
  const due = due_by === 'day' && form === 'near' ? soon : whenIn(due_on ?? '', due_by, today)
  const open = all - done
  return `was due ${due}, and ${all === 0 ? 'no issue is in it yet' : `${number(open)} of its ${number(all)} ${all === 1 ? 'issue' : 'issues'} ${open === 1 ? 'is' : 'are'} still open`}.`
}

/** "31 hours of work". Nothing if nobody worked. */
export function hours(worked: number): string {
  if (worked <= 0) return ''
  const count = Math.floor(worked / 3_600_000)
  return count === 0 ? 'Less than an hour of work' : `${number(count)} ${count === 1 ? 'hour' : 'hours'} of work`
}

const weekdayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const weekdayName = (weekday: number) => weekdayNames[weekday] ?? ''

/** "An update is asked for every Monday." */
export function everyWords({ weeks, weekday }: UpdateEvery): string {
  if (weeks === null) return 'No updates requested.'
  return `An update is asked for every ${weeks === 1 ? '' : `${ordinal(weeks)} `}${weekdayName(weekday)}.`
}

const nth = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth']
/** "2nd", for a place with little room. */
export const shortOrdinal = (n: number) => `${String(n)}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`
export const ordinal = (n: number) => nth[n] ?? shortOrdinal(n)

/** `strong` is what the owner planned, and `more` how much that is beyond what usually gets done. */
export function howUsual(planned: number, usual: readonly [number, number] | null): { before: string; strong: string; more: string } {
  const before = usual === null ? 'There’s no typical completion rate yet.' : `You usually finish ${between(usual)}.`
  if (planned === 0) return { before, strong: 'Nothing is planned yet', more: '' }
  const more = usual === null ? 0 : planned - usual[1]
  return { before, strong: `${number(planned)} ${planned === 1 ? 'is' : 'are'} planned`, more: more > 0 ? `${number(more)} more than that` : '' }
}

/** "9 to 14" */
export const between = ([low, high]: readonly [number, number]) => (low === high ? number(low) : `${number(low)} to ${number(high)}`)

/** What was counted between two updates. The first two always stand there, and the others if there
    is one. */
export function counted(facts: Facts): { issues: string[]; what: string }[] {
  const { done, added, canceled, sent_back, stuck, waits_for_owner } = facts
  const all: [string[], string][] = [
    [done, 'done'], [added, 'added'], [canceled, 'canceled'], [sent_back, 'sent back'], [stuck, 'stuck'],
    [waits_for_owner, waits_for_owner.length === 1 ? 'waits for you' : 'wait for you'],
  ]
  return all.map(([issues, what]) => ({ issues, what })).filter(({ issues, what }) => issues.length > 0 || what === 'done' || what === 'added')
}

const healths: Record<Health, string> = { off_track: 'Off track', at_risk: 'At risk', on_track: 'On track' }
export const healthName = (health: Health) => healths[health]

/** What was said about each project, counted. It stands beside what somebody said about the whole,
    and never takes its place. One that is finished or paused is said as that, and not by what somebody
    said about it before. One that was canceled isn't named. */
export function withHealth(all: readonly { project: { state: string }; said: HealthSaid | null }[]): string {
  const as: Record<string, string> = { completed: 'finished', paused: 'paused' }
  const said = all.filter((one) => !isCanceled(one)).map((one) => as[one.project.state] ?? (one.said ? healthName(one.said.health).toLowerCase() : 'without an update'))
  return [...Object.values(healths).map((name) => name.toLowerCase()), 'paused', 'finished', 'without an update']
    .map((name) => [said.filter((one) => one === name).length, name] as const)
    .flatMap(([count, name]) => (count > 0 ? [`${number(count)} ${name}`] : []))
    .join(', ')
}
