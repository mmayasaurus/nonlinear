import { later } from '../../parts/days.ts'
import type { Draft } from '../../parts/drafts.ts'
import { listed } from '../../parts/listed.ts'
import { weekdayOf } from '../../parts/typed-day.ts'
import { whoName } from '../issues/words.tsx'
import type { Every, Repeat, RepeatDraft } from '../planning/made-of.ts'
import { ordinal, shortOrdinal, weekdayName } from '../planning/words.ts'
import type { Automation } from '../../wire/Automation.ts'
import type { ScheduleDraft } from './come-back.tsx'

// When something comes back, in words. Which days those are, only the server works out.

const times = new Intl.DateTimeFormat('en-US', { timeStyle: 'short', timeZone: 'UTC' })
const dates = new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })
const wholeDates = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' })

/** "8:00 AM" */
export const timeWords = (at: string) => times.format(new Date(`1970-01-01T${at}Z`))

const isWorkWeek = (days: readonly number[]) => days.length === 5 && !days.includes(0) && !days.includes(6)

function days({ every, each }: Repeat): string {
  const one = each === 1
  const nth = one ? '' : `${ordinal(each)} `
  /** "each month", "every third month" */
  const each_ = (unit: string) => (one ? `each ${unit}` : `every ${nth}${unit}`)
  if (typeof every === 'string') return `Every ${nth}${every}`
  if ('week' in every) {
    const names = listed(every.week.map(weekdayName))
    if (every.week.length === 7) return one ? 'Every day' : `Every day of every ${nth}week`
    if (isWorkWeek(every.week)) return one ? 'Every weekday' : `Weekdays of every ${nth}week`
    return one || every.week.length === 1 ? `Every ${nth}${names}` : `${names} of every ${nth}week`
  }
  if ('month_day' in every) return `The ${every.month_day === 31 ? 'last day' : shortOrdinal(every.month_day)} of ${each_('month')}`
  if ('month_weekday' in every) {
    const { nth: at, weekday } = every.month_weekday
    return `The ${at < 0 ? 'last' : ordinal(at)} ${weekdayName(weekday)} of ${each_('month')}`
  }
  const { month, day } = every.year
  return `Every ${nth}year on ${dates.format(new Date(Date.UTC(2024, month - 1, day)))}`
}

/** "Every second Monday at 8:00 AM". What is made as its day begins says no time. */
export const repeatWords = (repeat: Repeat) => `${days(repeat)}${repeat.at === '00:00' ? '' : ` at ${timeWords(repeat.at)}`}`

/** A time as somebody types it: "8", "8:10", "8:10 pm", "20:10". All that it can mean. */
export function typedTimes(typed: string): string[] {
  const [, h, m = '00', half] = /^(\d{1,2})(?::(\d\d))?\s*([ap])?\.?m?\.?$/i.exec(typed.trim()) ?? []
  const [hour, minute] = [Number(h), Number(m)]
  if (h === undefined || hour > 23 || minute > 59) return []
  const say = (at: number) => `${String(at).padStart(2, '0')}:${m}`
  if (hour === 0 || hour > 12) return half === undefined ? [say(hour)] : []
  const [am, pm] = [say(hour % 12), say((hour % 12) + 12)]
  if (half === undefined) return [am, pm]
  return [half.toLowerCase() === 'a' ? am : pm]
}

export type Unit = 'day' | 'weekday' | 'week' | 'month' | 'year'

export function unitOf(every: Every): Unit {
  if (typeof every === 'string') return every
  if ('week' in every) return 'week'
  return 'year' in every ? 'year' : 'month'
}

const monthAndDay = (day: string) => ({ month: Number(day.slice(5, 7)), day: Number(day.slice(8, 10)) })

/** What another unit begins with: the day from which it counts. */
export function everyFrom(unit: Unit, from: string): Every {
  switch (unit) {
    case 'week': return { week: [weekdayOf(from)] }
    case 'month': return { month_day: monthAndDay(from).day }
    case 'year': return { year: monthAndDay(from) }
    default: return unit
  }
}

/** Another first day. What comes once a year comes on that one. */
export const beginOn = (draft: RepeatDraft, first_on: string): RepeatDraft => ({
  ...draft,
  first_on,
  repeat: unitOf(draft.repeat.every) === 'year' ? { ...draft.repeat, every: everyFrom('year', first_on) } : draft.repeat,
})

/** A new one: once a week, from tomorrow on, for whoever is free. */
export function usualRepeat(today: string): RepeatDraft {
  const first_on = later(today, { days: 1 })
  return { template: null, first_on, repeat: { every: everyFrom('week', first_on), each: 1, at: '08:00' }, due_after_days: null, turns: [] }
}

/** "agent-a gets the first one, agent-b the second." */
export function turnWords(turns: readonly string[]): string {
  const [first, ...others] = turns
  if (first === undefined) return 'Any available agent can claim it.'
  const gets = `${whoName(first)} ${first === 'owner' ? 'get' : 'gets'}`
  if (others.length === 0) return `${gets} every issue.`
  const name = (who: string) => (who === 'owner' ? 'you' : who)
  return `${gets} the first issue, ${others.slice(0, 2).map((who, i) => `${name(who)} the ${ordinal(i + 2)}`).join(', ')}${turns.length > 3 ? ', and so on' : ''}.`
}

export const dueAfter = (days: number | null) => (days === null ? 'No date' : days === 0 ? 'The same day' : `${String(days)} ${days === 1 ? 'day' : 'days'} later`)

/** All that a schedule says, in the words of its form. */
export const scheduleWords = ({ repeat, first_on, due_after_days, turns }: Omit<RepeatDraft, 'template' | 'first_on'> & { first_on: string | null }, wait: boolean, who: ScheduleDraft['who'] = 'free') => [
  repeatWords(repeat),
  ...(first_on === null ? [] : [`Starts ${wholeDates.format(new Date(`${first_on}T00:00Z`))}`]),
  due_after_days === null ? 'No due date' : due_after_days === 0 ? 'Due the same day' : `Due ${dueAfter(due_after_days)}`,
  turns.length === 0 ? (who === 'free' ? 'Use template assignment' : 'Choose an assignee')
    : `${turns.length === 1 ? 'Assigned to' : 'Assigned in rotation to'} ${listed(turns.map((name) => name === 'owner' ? 'you' : name))}`,
  wait ? 'Wait for the previous issue to close' : 'Create another issue even if the previous one is open',
].join(' · ')

/** What a draft of a schedule says to a person. It is kept as the values of its form. `name`: what
    the schedule was called, if it was there already. */
export function scheduleDraftWords({ from, text }: Pick<Draft, 'from' | 'text'>, templates: readonly { id: number; name: string }[] = []): { name?: string; words: string } {
  try {
    const was = (from === '' ? null : JSON.parse(from)) as Automation | null
    const { draft, who, wait } = JSON.parse(text) as ScheduleDraft
    const turns = who === 'free' ? [] : who === 'same' ? draft.turns.slice(0, 1) : draft.turns
    const before = was && typeof was.when === 'object' && 'clock' in was.when ? was.when.clock.template : null
    const template = templates.find(({ id }) => id === draft.template)?.name
    const its = draft.template === before ? '' : template !== undefined ? `Template: ${template} · ` : before === null ? 'Template unavailable · ' : 'Template changed · '
    return { ...(was && { name: was.name }), words: its + scheduleWords({ ...draft, turns }, wait, who) }
  } catch {
    // Written by another version of Nonlinear. The draft itself stays as it is.
    return { words: 'Can’t preview this schedule.' }
  }
}
