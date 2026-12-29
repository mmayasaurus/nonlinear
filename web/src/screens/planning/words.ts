import { dayInWords } from '../../parts/ago.tsx'
import { away, daysTo } from '../../parts/days.ts'
import { number } from '../../parts/number.ts'
import type { DueBy, Facts, Health, HealthSaid, Milestone } from './made-of.ts'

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
    and never takes its place. */
export function withHealth(all: readonly { project: { state: string }; said: HealthSaid | null }[]): string {
  const said = all.map((one) => (one.project.state === 'completed' ? 'finished' : one.said ? healthName(one.said.health).toLowerCase() : 'without an update'))
  return [...Object.values(healths).map((name) => name.toLowerCase()), 'finished', 'without an update']
    .map((name) => [said.filter((one) => one === name).length, name] as const)
    .flatMap(([count, name]) => (count > 0 ? [`${number(count)} ${name}`] : []))
    .join(', ')
}
