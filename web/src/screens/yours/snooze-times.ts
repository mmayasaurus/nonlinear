import { CalendarDate, CalendarDateTime, fromAbsolute, getDayOfWeek, parseDate, toCalendarDate, toZoned } from '@internationalized/date'
import { when } from '../../parts/ago.tsx'
import type { Ms } from './made-of.ts'

// Until when an issue can be put away. The core only gets a time. Which one "tomorrow" is, is
// worked out here, by the calendar of the Mac: a day on which the clocks change has 23 or 25
// hours.

/** The time zone of the Mac, as it is now. The library for days keeps the first one that it saw
    until the page is loaded again, also after a journey. */
export const zoneNow = () => new Intl.DateTimeFormat().resolvedOptions().timeZone

const EVENING = 17
const MORNING = 8

export interface SnoozeChoice {
  id: 'today' | 'tomorrow' | 'monday'
  name: string
  at: Ms
  /** When that is, in a few letters. */
  says: string
}

const atHour = (day: CalendarDate, hour: number, zone: string): Ms =>
  toZoned(new CalendarDateTime(day.year, day.month, day.day, hour), zone).toDate().getTime()

/** Eight in the morning of a day like "2026-12-28". */
export function morningOf(day: string, zone: string): Ms {
  return atHour(parseDate(day), MORNING, zone)
}

/** Whether a time is over right now. "No date" never is. */
export const isPast = (until: Ms | null): boolean => until !== null && until <= Date.now()

/** When an issue comes back on a day that somebody picked. Nothing if that is over already. */
export function backOn(day: string, now: Ms = Date.now(), zone = zoneNow()): Ms | null {
  return [MORNING, EVENING].map((hour) => atHour(parseDate(day), hour, zone)).find((at) => at > now) ?? null
}

/** The quick choices. One whose time is over isn't there, and no day stands there twice. */
export function snoozeChoices(now: Ms, zone: string): SnoozeChoice[] {
  const today = toCalendarDate(fromAbsolute(now, zone))
  const tomorrow = today.add({ days: 1 })
  const toMonday = (7 - getDayOfWeek(today, 'en-US', 'mon')) % 7 || 7
  /** The day before the time, if there is one. Put together here: browsers join the two differently. */
  const say = (at: Ms, day?: Intl.DateTimeFormatOptions) =>
    [day, { hour: 'numeric', minute: '2-digit' } as const]
      .flatMap((form) => (form ? new Intl.DateTimeFormat('en-US', { timeZone: zone, ...form }).format(at).replace(/\u202f/g, ' ') : []))
      .join(', ')
  const evening = atHour(today, EVENING, zone)
  const next = atHour(tomorrow, MORNING, zone)
  const monday = atHour(today.add({ days: toMonday }), MORNING, zone)
  return [
    ...(evening > now ? [{ id: 'today', name: 'Later today', at: evening, says: say(evening) } as const] : []),
    { id: 'tomorrow', name: 'Tomorrow', at: next, says: say(next, { weekday: 'short' }) },
    ...(toMonday > 1 ? [{ id: 'monday', name: 'Monday', at: monday, says: say(monday, { month: 'short', day: 'numeric' }) } as const] : []),
  ]
}

/** "until Monday, December 21" where there is room, and "until December 21" where there isn't. */
export function untilWords(until: Ms | null, now: Ms): { long: string; short: string } {
  if (until === null) return { long: 'until you wake it', short: 'until you wake it' }
  if (when(until, now, 'day') === 'Today') {
    const time = when(until, now, 'time')
    return { long: `until ${time} today`, short: `until ${time}` }
  }
  return { long: `until ${when(until, now, 'date')}`, short: `until ${when(until, now, 'plain')}` }
}

/** What is asked before a claim ends for it. */
export function asked(id: string, until: Ms | null, now: Ms): string {
  if (until === null) return `Snooze ${id} until you wake it?`
  const day = when(until, now, 'day')
  if (day === 'Today') return `Snooze ${id} until ${when(until, now, 'time')}?`
  if (day === 'Tomorrow') return `Snooze ${id} until tomorrow?`
  // Within the next week the weekday is enough.
  const days = Math.round((until - now) / 86_400_000)
  return `Snooze ${id} until ${days < 7 ? (when(until, now, 'date').split(',')[0] ?? day) : when(until, now, 'plain')}?`
}
