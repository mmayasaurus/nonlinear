import { useSyncExternalStore } from 'react'
import { clockNow, onClock, onSecond } from './clock.ts'

/** What the page's clock makes of something, such as `(now) => lasting(since, now)`. It is
    drawn again only when that changes. There is one clock for the whole page, so nothing on
    a screen needs a timer of its own. */
export function useClock<T extends string | number | boolean>(say: (now: number) => T, everySecond = false): T {
  const read = () => say(clockNow())
  return useSyncExternalStore(everySecond ? onSecond : onClock, read, read)
}

const MINUTE = 60_000
/** The Mac's clock may have been put back by this much without a word about it. */
const GAP = 2 * MINUTE

/** How long ago something was, in the same words as the server's messages. */
export function ago(at: number, now: number): string {
  if (now - at < -GAP) return 'at an unknown time (the clock was changed)'
  const span = count(at, now, ['minute', 'hour', 'day'])
  return span ? `${span[0]}${span[1] === 1 ? '' : 's'} ago` : 'less than a minute ago'
}

/** The same, short: "9 min ago". */
export function agoShort(at: number, now: number): string {
  return now - at < -GAP ? 'at an unknown time' : `${lasting(at, now)} ago`
}

/** How long something has been so, short enough for a card: "12 min", "3 hr", "2 days". */
export function lasting(since: number, now: number): string {
  if (now - since < -GAP) return 'unknown'
  const span = count(since, now, ['min', 'hr', 'day'])
  if (!span) return 'under 1 min'
  return span[0].endsWith('day') && span[1] !== 1 ? `${span[0]}s` : span[0]
}

function count(
  from: number,
  now: number,
  [minute, hour, day]: readonly [string, string, string],
): [string, number] | undefined {
  const minutes = Math.floor(Math.max(0, now - from) / MINUTE)
  if (minutes === 0) return undefined
  const [much, unit] =
    minutes < 60
      ? [minutes, minute]
      : minutes < 1440
        ? [Math.floor(minutes / 60), hour]
        : [Math.floor(minutes / 1440), day]
  return [`${String(much)} ${unit}`, much]
}

const inUtc = (how: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { ...how, timeZone: 'UTC' })
const dates = {
  time: inUtc({ timeStyle: 'short' }),
  weekday: inUtc({ weekday: 'long' }),
  briefWeekday: inUtc({ weekday: 'short' }),
  day: inUtc({ month: 'long', day: 'numeric' }),
  short: inUtc({ month: 'short', day: 'numeric' }),
  shortAndYear: inUtc({ dateStyle: 'medium' }),
  dayAndYear: inUtc({ dateStyle: 'long' }),
  full: inUtc({ dateStyle: 'long', timeStyle: 'short' }),
}

/** What the calendar and the clock on the wall say at a time, as if that were UTC. When the
    Mac goes to another time zone, `Date` goes along. What `Intl` made before doesn't: it
    would name the wrong day until the page is loaded again. So ours only ever sees this. */
function here(at: number): number {
  const wall = new Date(at)
  return Date.UTC(wall.getFullYear(), wall.getMonth(), wall.getDate(), wall.getHours(), wall.getMinutes())
}

/** How a time is said:
    - `near`: "2:22 PM", and for another day "Yesterday", "Tuesday" or "December 19"
    - `day`: "Today", "Yesterday", "Tuesday" or "December 19"
    - `on`: the same inside a sentence: "today", "yesterday"
    - `time`: "2:22 PM", whichever day it was
    - `at`: inside a sentence: "today at 2:22 PM", "Tuesday at 7:00 PM"
    - `line`: at the start of a line: "Today, 2:22 PM"
    - `date`: "Wednesday, December 23"
    - `brief`: "Wed, December 23"
    - `plain`: "December 23", even if that is today
    - `short`: "Dec 23", where there is little room, and "Dec 23, 2027" if that is far away */
export type Form = 'near' | 'time' | 'at' | 'line' | DayForm
/** Those that need no time. */
export type DayForm = 'day' | 'on' | 'date' | 'brief' | 'plain' | 'short'

/** When something was, or will be, as one says it. */
export function when(at: number, now: number, form: Form): string {
  return say(here(at), here(now), form)
}

/** A day without a time, such as `due_on`, as one says it on another day. Both are like
    "2026-12-31". Nothing if one of them isn't a day. */
export function dayInWords(on: string, today: string, form: DayForm): string {
  const [then, now] = [noonOf(on), noonOf(today)]
  return then === undefined || now === undefined ? '' : say(then, now, form)
}

/** Both are what the calendar says, as if it were UTC. */
function say(then: number, now: number, form: Form): string {
  const days = daysBetween(then, now)
  const time = dates.time.format(then)
  if (form === 'time' || (form === 'near' && days === 0)) return time

  // In December everybody knows which January is meant.
  const isFar = new Date(then).getUTCFullYear() !== new Date(now).getUTCFullYear() && Math.abs(days) > 183
  if (form === 'short') return (isFar ? dates.shortAndYear : dates.short).format(then)
  const date = (isFar ? dates.dayAndYear : dates.day).format(then)
  if (form === 'plain') return date
  if (form === 'date') return `${dates.weekday.format(then)}, ${date}`
  if (form === 'brief') return `${dates.briefWeekday.format(then)}, ${date}`

  const near = ({ 0: 'Today', 1: 'Yesterday', '-1': 'Tomorrow' } as Record<number, string>)[days]
  // Alone, the weekday is that of the last week. With a time it can also be the next one.
  const isInWeek = form === 'at' || form === 'line' ? Math.abs(days) < 7 : days > 0 && days < 7
  const day = near ?? (isInWeek ? dates.weekday.format(then) : date)
  if (form === 'line') return `${day}, ${time}`
  if (form === 'near' || form === 'day') return day
  const inside = near ? day.toLowerCase() : day
  return form === 'at' ? `${inside} at ${time}` : inside
}

/** Whole days by the calendar. */
function daysBetween(then: number, now: number): number {
  const day = (at: number) => Math.floor(at / (24 * 60 * MINUTE))
  return day(now) - day(then)
}

/** The middle of a day without a time, as if it were UTC. Nothing if it isn't a day. */
function noonOf(on: string): number | undefined {
  if (!/^\d{4}-\d\d-\d\d$/.test(on) || on.startsWith('0000')) return undefined
  const noon = Date.parse(`${on}T12:00Z`)
  // Some take February 30 for March 2.
  return !Number.isNaN(noon) && new Date(noon).toISOString().startsWith(on) ? noon : undefined
}

/** Whether it is a day as the core keeps it: "2026-12-31". */
export function isDay(on: string): boolean {
  return noonOf(on) !== undefined
}

/** How many days ago something was due. 0 if it isn't over, and also on the day itself. */
export function daysOver(on: string, now: number): number {
  const noon = noonOf(on)
  return noon === undefined ? 0 : Math.max(0, daysBetween(noon, here(now)))
}

interface TimeProps {
  /** UTC milliseconds, as the server gives them. */
  at: number
}

export const calendarDate = (at: number, now: number) =>
  (new Date(at).getFullYear() === new Date(now).getFullYear() ? dates.day : dates.dayAndYear).format(here(at))

export const exactTime = (at: number) => dates.full.format(here(at))

function Time({ at, words }: TimeProps & { words: string }) {
  // By the clock too: the words can stay the same when the Mac goes to another time zone.
  const title = useClock(() => exactTime(at))
  return (
    <time dateTime={new Date(at).toISOString()} title={title}>
      {words}
    </time>
  )
}

/** "4 minutes ago", which moves on by itself. `short`: "4 min ago". */
export function Ago({ at, short = false }: TimeProps & { short?: boolean }) {
  return <Time at={at} words={useClock((now) => (short ? agoShort(at, now) : ago(at, now)))} />
}

/** How long something has been so: "4 min". For "Quiet for 2 hr", "working, 12 min". */
export function Lasting({ since }: { since: number }) {
  return <Time at={since} words={useClock((now) => lasting(since, now))} />
}

/** When something was, or will be: "2:22 PM", "Yesterday", "Tuesday", "December 19". It
    changes at midnight. The other forms are at `Form`. */
export function When({ at, form = 'near' }: TimeProps & { form?: Form }) {
  return <Time at={at} words={useClock((now) => when(at, now, form))} />
}

/** A day without a time: "Tomorrow", "December 28". Nothing if it isn't a day. */
export function Day({ on, form = 'day' }: { on: string; form?: DayForm }) {
  const noon = noonOf(on)
  const words = useClock((now) => (noon === undefined ? '' : say(noon, here(now), form)))
  return noon === undefined ? null : <time dateTime={on}>{words}</time>
}

/** "Overdue by 2 days", or nothing while it isn't. For `<Flag kind="overdue">`. */
export function Overdue({ on }: { on: string }) {
  const days = useClock((now) => daysOver(on, now))
  return days === 0 ? null : `Overdue by ${String(days)} ${days === 1 ? 'day' : 'days'}`
}
