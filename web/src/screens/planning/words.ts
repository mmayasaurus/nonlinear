import { dayInWords } from '../../parts/ago.tsx'
import { away, daysTo } from '../../parts/days.ts'
import type { DueBy, Health, HealthSaid, Milestone } from './made-of.ts'

// What the pages of planning say about days and numbers.

const months = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' })
const parts = ['first', 'second', 'third', 'last'] as const
const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1)

/** Inside a sentence, with its little word: "on January 29", "in March", "in the first quarter of
    2027". Nothing if it isn't a day. */
function within(on: string, by: DueBy, today: string): { little: string; words: string } | undefined {
  const plain = dayInWords(on, today, 'plain')
  if (plain === '') return undefined
  const [year = '', month = ''] = on.split('-')
  const at = Number(month) - 1
  switch (by) {
    case 'day': return { little: 'on', words: plain }
    case 'month': return { little: 'in', words: `${months.format(new Date(`${on}T12:00Z`))}${plain.endsWith(year) ? ` ${year}` : ''}` }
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

/** All that is in it is done. One without issues isn't finished: nothing was done in it. */
export const isFinished = ({ all, done }: Pick<Milestone, 'all' | 'done'>) => all > 0 && done >= all

/** What stands below the name of a step. */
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

/** "December 7 to 20" */
export function range(from: string, to: string, today: string): string {
  const [begin, end] = [dayInWords(from, today, 'plain'), dayInWords(to, today, 'plain')]
  if (from === to) return begin
  return from.slice(0, 7) === to.slice(0, 7) ? `${begin.replace(/, \d+$/, '')} to ${end.replace(/^\w+ /, '')}` : `${begin} to ${end}`
}

export function daysLeft(days: number): string {
  if (days < 0) return 'over'
  return days === 0 ? 'ends today' : `${String(days)} ${days === 1 ? 'day' : 'days'} left`
}

const nth = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth']
export function ordinal(n: number): string {
  const end = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
  return nth[n] ?? `${String(n)}${end}`
}

/** `strong` is what the owner planned, and `more` how much that is beyond what usually gets done. */
export function howUsual(planned: number, usual: readonly [number, number] | null): { before: string; strong: string; more: string } {
  const before = usual === null ? 'How many you usually finish isn’t known yet.' : `You usually finish ${between(usual)}.`
  if (planned === 0) return { before, strong: 'Nothing is planned yet', more: '' }
  const more = usual === null ? 0 : planned - usual[1]
  return { before, strong: `${String(planned)} ${planned === 1 ? 'is' : 'are'} planned`, more: more > 0 ? `${String(more)} more than that` : '' }
}

/** "9 to 14" */
export const between = ([low, high]: readonly [number, number]) => (low === high ? String(low) : `${String(low)} to ${String(high)}`)

const healths: Record<Health, string> = { off_track: 'Off track', at_risk: 'At risk', on_track: 'On track' }
export const healthName = (health: Health) => healths[health]

/** What was said about each project, counted. It stands beside what somebody said about the whole,
    and never takes its place. */
export function withHealth(all: readonly { project: { state: string }; said: HealthSaid | null }[]): string {
  const said = all.map((one) => (one.project.state === 'completed' ? 'finished' : one.said ? healthName(one.said.health).toLowerCase() : 'without an update'))
  return [...Object.values(healths).map((name) => name.toLowerCase()), 'finished', 'without an update']
    .map((name) => [said.filter((one) => one === name).length, name] as const)
    .flatMap(([count, name]) => (count > 0 ? [`${String(count)} ${name}`] : []))
    .join(', ')
}
