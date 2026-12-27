import { when } from '../../parts/ago.tsx'
import type { Limit, Ms, PlanAccount } from '../usage-and-files.ts'

/** 951_000 -> "951K", 2_100_000 -> "2.1M", 38_000_000 -> "38M". Small numbers as they are. */
export function big(n: number): string {
  if (n < 1_000) return String(Math.round(n))
  // Rounded first: 999_600 is 1.0M, not 1000K.
  if (n < 999_500) return `${String(Math.round(n / 1_000))}K`
  if (n < 9_950_000) return `${(n / 1e6).toFixed(1)}M`
  if (n < 999_500_000) return `${String(Math.round(n / 1e6))}M`
  return `${(n / 1e9).toFixed(1)}B`
}

/** For a sentence: "16.6 million". */
export function bigInWords(n: number): string {
  if (n < 1_000_000) return Math.round(n).toLocaleString('en-US')
  if (n < 999_950_000) return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')} million`
  return `${(n / 1e9).toFixed(1).replace(/\.0$/, '')} billion`
}

/** "62% used". It says 100 only when it is, and 0 only when nothing is used. */
export function percent(used: number): string {
  if (used > 0 && used < 1) return 'Under 1%'
  if (used > 99 && used < 100) return '99%'
  return `${String(Math.round(used))}%`
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE

/** Two parts at most: "35 min", "2 hr 40 min", "1 day 3 hr". */
export function took(ms: Ms): string {
  const minutes = Math.round(ms / MINUTE)
  if (minutes < 1) return 'under 1 min'
  const of = (much: number, unit: string) => (much === 0 ? '' : `${String(much)} ${unit}`)
  if (minutes < 60) return of(minutes, 'min')
  if (minutes < 1440) return `${of(Math.floor(minutes / 60), 'hr')} ${of(minutes % 60, 'min')}`.trimEnd()
  const hours = Math.round(minutes / 60)
  const days = Math.floor(hours / 24)
  return `${of(days, days === 1 ? 'day' : 'days')} ${of(hours % 24, 'hr')}`.trimEnd()
}

/** For a column: whole hours, "26 hr". */
export function hours(ms: Ms): string {
  return ms > 0 && ms < HOUR ? 'under 1 hr' : `${String(Math.round(ms / HOUR))} hr`
}

/** "a", "a and b", "a, b and c". */
export function listed(names: readonly string[]): string {
  const last = names.at(-1) ?? ''
  return names.length < 2 ? last : `${names.slice(0, -1).join(', ')} and ${last}`
}

export function many(n: number, one: string, more = `${one}s`): string {
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : more}`
}

/** Nobody knows it to the minute, so it says none: "today around 5 PM". */
export function around(at: Ms, now: Ms): string {
  if (at - now < HOUR) return 'within the hour'
  // To the full hour of the clock on the wall. Some places are half an hour off.
  const hour = new Date(at)
  hour.setMinutes(hour.getMinutes() + 30)
  hour.setMinutes(0, 0, 0)
  return when(hour.getTime(), now, 'at').replace(/ at (\d+):00/, ' around $1')
}

/** Inside a sentence: "at 1:50 PM", and for another day "yesterday at 1:50 PM". */
export function atTime(at: Ms, now: Ms): string {
  return when(at, now, 'day') === 'Today' ? `at ${when(at, now, 'time')}` : when(at, now, 'at')
}

export function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

/** When a limit is used up before it begins again. Nothing if it lasts, or if what was worked
    out is over by now. */
export function runsOut(limit: Limit, now: Ms): Ms | undefined {
  const { runs_out, full_again, used } = limit
  if (runs_out === null || used >= 100 || runs_out <= now) return undefined
  return full_again !== null && runs_out >= full_again ? undefined : runs_out
}

export function isUsedUp(limit: Limit, now: Ms): boolean {
  return limit.used >= 100 && (limit.full_again === null || limit.full_again > now)
}

/** The limit of an account that is over first, if one is. */
function trouble(account: PlanAccount, now: Ms): string | undefined {
  if (account.answer.kind !== 'limits') return undefined
  const { limits } = account.answer
  if (limits.some((limit) => isUsedUp(limit, now))) return `${account.name} is used up.`
  const first = Math.min(...limits.map((limit) => runsOut(limit, now) ?? Infinity))
  return first === Infinity ? undefined : `${account.name} runs out ${around(first, now)}.`
}

export interface Headline {
  look: 'stuck' | 'prog' | 'done' | 'mut'
  /** What matters most. */
  first: string
  rest: string
}

/** The one sentence at the top of the plans: what needs a look, the worst first. */
export function headline(accounts: readonly PlanAccount[], now: Ms): Headline {
  const kind = (which: PlanAccount['answer']['kind']) => accounts.filter(({ answer }) => answer.kind === which)
  const over = accounts.flatMap((account) => trouble(account, now) ?? [])
  const said = [
    ...over,
    ...kind('no_answer').map(({ name }) => `${name} didn’t answer.`),
    ...kind('odd').map(({ name }) => `Of ${name} nothing is known now.`),
    ...kind('paid_key').map(({ name }) => `${name} costs money right now.`),
  ]
  const known = kind('limits').length
  const [first, ...others] = said
  if (first === undefined) {
    if (known > 0) return { look: 'done', first: known === 1 ? 'Your plan has room.' : 'Your plans have room.', rest: '' }
    const isAsking = kind('asking').length > 0
    return { look: 'mut', first: isAsking ? 'Asking how much is left.' : 'Nobody can say how much is left.', rest: '' }
  }
  // Whoever runs out has limits too, so there has to be one more.
  const rest = others.length === 0 && known > over.length ? ['The others have room.'] : others.slice(0, 2)
  const more = others.length - 2
  if (more > 0) rest.push(`${String(more)} more ${more === 1 ? 'needs' : 'need'} a look.`)
  return { look: over.length > 0 ? 'stuck' : 'prog', first, rest: rest.join(' ') }
}

const steps = [1, 2, 2.5, 5, 10]

/** Two or three round numbers for the lines behind bars, from 0 on, and where the chart ends. */
export function ticks(most: number): { at: number[]; top: number } {
  if (!(most > 0)) return { at: [0], top: 1 }
  const rough = most / 2
  const ten = 10 ** Math.floor(Math.log10(rough))
  const step = Math.max(1, (steps.find((one) => one * ten >= rough * 0.8) ?? 10) * ten)
  // Room for the number over the highest one.
  const top = most * 1.3
  const at = [0]
  for (let line = step; line <= most * 1.18; line += step) at.push(line)
  return { at, top }
}

/** So many days are one bar each. More are put together by weeks, or a bar would be too thin
    to point at. */
const MOST_BARS = 100

/** The days as bars, the newest last. A week ends on the last day that there is. */
export function inBars<T extends { day: string }>(days: readonly T[]): T[][] {
  if (days.length <= MOST_BARS) return days.map((day) => [day])
  const weeks: T[][] = []
  for (let end = days.length; end > 0; end -= 7) weeks.unshift(days.slice(Math.max(0, end - 7), end))
  return weeks
}

/** `null` stands for "not known". Of a week the known days count, if there is one. */
export function sum(values: readonly (number | null)[]): number | null {
  const known = values.filter((value) => value !== null)
  return known.length === 0 ? null : known.reduce((all, value) => all + value, 0)
}
