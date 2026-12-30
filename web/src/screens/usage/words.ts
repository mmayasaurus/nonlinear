import { when } from '../../parts/ago.tsx'
import { listed } from '../../parts/listed.ts'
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
export function percent(used: number | null): string {
  if (!isNumber(used)) return 'Not known'
  if (used > 0 && used < 1) return 'Under 1%'
  return `${String(shown(used))}%`
}

/** The whole number that stands there. */
const shown = (used: number) => (used > 99 && used < 100 ? 99 : Math.round(used))

/** A program can send anything. Only this is a number of percent. */
const isNumber = (used: unknown): used is number => typeof used === 'number' && Number.isFinite(used) && used >= 0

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

/** After "within": nobody says "within under 1 min". */
export const within = (ms: Ms) => (Math.round(ms / MINUTE) < 1 ? 'a minute' : took(ms))

/** For a column: whole hours, "26 hr". */
export function hours(ms: Ms): string {
  return ms > 0 && ms < HOUR ? 'under 1 hr' : `${String(Math.round(ms / HOUR))} hr`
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

/** Whether a limit says something about now. One that has begun again since isn't known until
    the next answer, and neither is one whose number is none. */
export function isKnown(limit: Limit, now: Ms): limit is Limit & { used: number } {
  return isNumber(limit.used) && (limit.full_again === null || limit.full_again > now)
}

/** When a limit is used up before it begins again. Nothing if it lasts, or if what was worked
    out is over by now. */
export function runsOut(limit: Limit, now: Ms): Ms | undefined {
  const { runs_out, full_again } = limit
  if (!isKnown(limit, now) || runs_out === null || limit.used >= 100 || runs_out <= now) return undefined
  return full_again !== null && runs_out >= full_again ? undefined : runs_out
}

export function isUsedUp(limit: Limit, now: Ms): boolean {
  return isKnown(limit, now) && limit.used >= 100
}

/** From here on a limit is nearly full, and nobody says that there is room. It goes by the
    number that is shown. */
export const NEARLY_FULL = 90

/** A limit by its name, which is the program's and can have a comma in it. */
export const quoted = (name: string) => `“${name}”`

/** What needs a look at a limit. */
export type Trouble = { limit: Limit; is: 'used_up' } | { limit: Limit; is: 'runs_out'; at: Ms }

/** The limits that are used up, then those that run out, the one that is over first before the
    others. */
export function troubles(limits: readonly Limit[], now: Ms): Trouble[] {
  const used = limits.filter((limit) => !limit.allowance?.costs_money && isUsedUp(limit, now)).map((limit) => ({ limit, is: 'used_up' as const }))
  const out = limits.flatMap((limit) => {
    if (limit.allowance?.costs_money) return []
    const at = runsOut(limit, now)
    return at === undefined ? [] : [{ limit, is: 'runs_out' as const, at }]
  })
  return [...used, ...out.sort((a, b) => a.at - b.at)]
}

/** What the limits of an account come to. A limit that is used up or runs out is named, because
    it may be the limit of one model only. The account as a whole is used up only if the server
    says that the limit counts for everything. */
function ofLimits(name: string, limits: readonly Limit[], now: Ms): { look: 'stuck' | 'prog'; says: string } | 'room' {
  const all = troubles(limits, now)
  const used = all.filter((one) => one.is === 'used_up').map(({ limit }) => limit)
  if (used.some(({ stops_all }) => stops_all === true)) return { look: 'stuck', says: `${name} is used up.` }
  if (used.length > 0) return { look: 'stuck', says: `${name}: ${listed(used.map((limit) => quoted(limit.name)))} ${used.length === 1 ? 'is' : 'are'} used up.` }
  const [first] = all
  if (first?.is === 'runs_out') {
    const which = first.limit.stops_all === true ? name : `${name}: ${quoted(first.limit.name)}`
    return { look: 'stuck', says: `${which} runs out ${around(first.at, now)}.` }
  }
  const known = limits.filter((limit) => isKnown(limit, now)).filter((limit) => !limit.allowance?.costs_money)
  const [fullest] = known.filter(({ used: much }) => shown(much) >= NEARLY_FULL).sort((a, b) => b.used - a.used)
  if (fullest) return { look: 'prog', says: `${name}: ${quoted(fullest.name)} is ${percent(fullest.used)} used.` }
  // It has limits, and none of them is known now. Without any, the program says that there is none.
  return limits.length > 0 && known.length === 0 ? { look: 'prog', says: `Of ${name} nothing is known now.` } : 'room'
}

export interface Headline {
  look: 'stuck' | 'prog' | 'done' | 'mut'
  /** What matters most. */
  first: string
  rest: string
}

/** The one sentence at the top of the plans: what needs a look, the worst first. It says that
    there is room only where a limit is known now and none is nearly full. */
export function headline(accounts: readonly PlanAccount[], now: Ms): Headline {
  const kind = (which: PlanAccount['answer']['kind']) => accounts.filter(({ answer }) => answer.kind === which)
  const limited = kind('limits').map(({ name, answer }) => ofLimits(name, answer.kind === 'limits' ? answer.limits : [], now))
  const roomy = limited.filter((one) => one === 'room').length
  const looked = limited.filter((one) => one !== 'room')
  const over = looked.filter(({ look }) => look === 'stuck').map(({ says }) => says)
  const said = [
    ...over,
    ...looked.filter(({ look }) => look === 'prog').map(({ says }) => says),
    ...kind('no_answer').map(({ name, answer }) => answer.kind === 'no_answer' && answer.reason ? `Of ${name} nothing is known now.` : `${name} didn’t answer.`),
    ...kind('odd').map(({ name }) => `Of ${name} nothing is known now.`),
    ...kind('used_model').map(({ name }) => `Nonlinear has stopped asking ${name}.`),
    ...kind('paid_key').map(({ name }) => `${name} costs money right now.`),
  ]
  const [first, ...others] = said
  if (first === undefined) {
    if (roomy > 0) return { look: 'done', first: roomy === 1 ? 'Your plan has room.' : 'Your plans have room.', rest: '' }
    const isAsking = kind('asking').length > 0
    return { look: 'mut', first: isAsking ? 'Asking how much is left.' : 'Nobody can say how much is left.', rest: '' }
  }
  const rest = others.length === 0 && roomy > 0 ? ['The others have room.'] : others.slice(0, 2)
  const more = others.length - 2
  if (more > 0) rest.push(`${String(more)} more ${more === 1 ? 'needs' : 'need'} a look.`)
  return { look: over.length > 0 ? 'stuck' : 'prog', first, rest: rest.join(' ') }
}

/** Why these can't be asked yet, if none of them can: the server asks each account at most
    every 10 minutes. Nothing if a press would ask at least one. */
export function tooEarly(accounts: readonly PlanAccount[], now: Ms): string {
  const waits = accounts.map(({ ask_again_at }) => (ask_again_at !== null && ask_again_at > now ? ask_again_at : undefined))
  const times = waits.filter((at) => at !== undefined)
  if (times.length === 0 || times.length < accounts.length) return ''
  const again = atTime(Math.min(...times), now)
  return accounts.length === 1
    ? `It was asked a moment ago. It can be asked again ${again}`
    : `They were asked a moment ago. The first of them can be asked again ${again}`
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
