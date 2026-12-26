import { useSyncExternalStore } from 'react'
import { clockNow, onClock } from './clock.ts'

/** What the page's clock makes of something. Drawn again only when that changes. */
function useClock(say: (now: number) => string): string {
  const read = () => say(clockNow())
  return useSyncExternalStore(onClock, read, read)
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

const dates = {
  time: new Intl.DateTimeFormat('en-US', { timeStyle: 'short' }),
  weekday: new Intl.DateTimeFormat('en-US', { weekday: 'long' }),
  day: new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric' }),
  dayAndYear: new Intl.DateTimeFormat('en-US', { dateStyle: 'long' }),
  full: new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeStyle: 'short' }),
}

/** Which day something was on, as one says it. `today` is what today is called: `time`
    gives the time of day instead. */
export function when(at: number, now: number, today: 'day' | 'time'): string {
  const then = new Date(at)
  const days = daysBetween(then, new Date(now))
  if (days === 0) return today === 'time' ? dates.time.format(then) : 'Today'
  if (days === 1) return 'Yesterday'
  if (days === -1) return 'Tomorrow'
  if (days > 1 && days < 7) return dates.weekday.format(then)
  const thisYear = then.getFullYear() === new Date(now).getFullYear()
  return (thisYear ? dates.day : dates.dayAndYear).format(then)
}

/** Whole days by the calendar. One of them may have 23 or 25 hours. */
function daysBetween(one: Date, other: Date): number {
  const noon = (date: Date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate(), 12)
  return Math.round((noon(other) - noon(one)) / (24 * 60 * MINUTE))
}

interface TimeProps {
  /** UTC milliseconds, as the server gives them. */
  at: number
}

function Time({ at, words }: TimeProps & { words: string }) {
  const then = new Date(at)
  return (
    <time dateTime={then.toISOString()} title={dates.full.format(then)}>
      {words}
    </time>
  )
}

/** "4 minutes ago", which moves on by itself. `short`: "4 min", for how long something has
    been so. */
export function Ago({ at, short = false }: TimeProps & { short?: boolean }) {
  return <Time at={at} words={useClock((now) => (short ? lasting(at, now) : ago(at, now)))} />
}

/** "2:22 PM", "Yesterday", "Tuesday" or "December 19", which changes at midnight.
    `day`: "Today" instead of the time. */
export function When({ at, day = false }: TimeProps & { day?: boolean }) {
  return <Time at={at} words={useClock((now) => when(at, now, day ? 'day' : 'time'))} />
}
