import { when } from '../../parts/ago.tsx'
import type { Ms } from '../rooms/made-of.ts'
import { atTime } from '../rooms/words.ts'

// Until when something is paused, and since when something is taken back. All of it goes by the
// clock on the wall.

const HOUR = 60 * 60_000

/** That hour of the same day, or of so many days later. */
function atHour(now: Ms, hour: number, days = 0): Ms {
  const at = new Date(now)
  at.setDate(at.getDate() + days)
  at.setHours(hour, 0, 0, 0)
  return at.getTime()
}

export type Until = 'hour' | 'evening' | 'morning' | 'own' | 'open'
export interface UntilChoice {
  id: Until
  name: string
  note: string
  /** `null`: it has no end. Nothing for a time of one's own. */
  at?: Ms | null
}

/** Whoever is up before this hour still calls it night: the next morning is that of today. */
const NIGHT = 5
const [MORNING, EVENING] = [9, 18]

/** How long something can be paused. From 6 PM on "this evening" isn't among them. */
export function untilChoices(now: Ms): UntilChoice[] {
  const isNight = new Date(now).getHours() < NIGHT
  const [evening, morning] = [atHour(now, EVENING), atHour(now, MORNING, isNight ? 0 : 1)]
  const time = (at: Ms) => when(at, now, 'time')
  const both = [
    ...(evening > now ? [{ id: 'evening', name: 'Until this evening', note: time(evening), at: evening } as const] : []),
    { id: 'morning', name: isNight ? 'Until this morning' : 'Until tomorrow morning', note: time(morning), at: morning } as const,
  ]
  return [
    { id: 'hour', name: 'For 1 hour', note: `Until ${time(now + HOUR)}`, at: now + HOUR },
    // The nearest first. At night that is the morning.
    ...(isNight ? both.toReversed() : both),
    { id: 'own', name: 'Until a specific time', note: '' },
    { id: 'open', name: 'Until I resume new work', note: '', at: null },
  ]
}

/** Behind "Until" and "Paused until": "6:00 PM", "tomorrow at 9:00 AM", "Friday at 9:00 AM". */
export function untilSaid(at: Ms | null, now: Ms): string {
  return at === null ? 'you resume new work' : atTime(at, now).replace(/^(at|on) /, '')
}

/** What somebody can mean by "6:30 PM", "6 pm", "18:30" or "noon", in minutes after midnight. "2:00"
    without a half of the day can be both, so those are two. A number alone is none: it is the
    beginning of a time. */
export function typedTimes(text: string): number[] {
  const words = text.trim().toLowerCase()
  if (words === 'noon') return [12 * 60]
  if (words === 'midnight') return [0]
  const [, hour = '', minute, half] = /^(\d{1,2})(?:[:.](\d\d))?(?: ?([ap])\.?(?:m\.?)?)?$/.exec(words) ?? []
  if (hour === '' || (minute === undefined && half === undefined)) return []
  const [h, m] = [Number(hour), Number(minute ?? 0)]
  const isHalf = h >= 1 && h <= 12
  if (m > 59 || h > 23 || (half !== undefined && !isHalf)) return []
  if (!isHalf) return [h * 60 + m]
  const morning = (h % 12) * 60 + m
  if (half !== undefined) return [half === 'p' ? morning + 12 * 60 : morning]
  return [morning, morning + 12 * 60]
}

/** Whether it can still become a time: "6", "6:3", "6:30 p". Nobody is told that it is wrong while
    they are in the middle of it. */
export function beginsTime(text: string): boolean {
  const words = text.trim().toLowerCase()
  return typedTimes(words).length === 0 && (/^\d{1,2}(?:[:.]\d?)?$/.test(words) || (words !== '' && ('noon'.startsWith(words) || 'midnight'.startsWith(words))))
}

/** Those times on a day as the core keeps it, "2026-12-30". None if one of the two isn't there. */
export function atTyped(day: string, text: string): Ms[] {
  const [year, month, date] = day.split('-').map(Number)
  if (year === undefined || month === undefined || date === undefined) return []
  return typedTimes(text).map((minutes) => new Date(year, month - 1, date, 0, minutes).getTime())
}

export interface SinceChoice {
  id: string
  /** "Today, 2:00 PM" */
  name: string
  note: string
  at: Ms
}

/** A time that somebody chose, as it is seen from now: "Today, 10:20 AM", "December 20, 10:20 AM". */
export const sinceSaid = (at: Ms, now: Ms): string => when(at, now, 'line')

/** Since when what an agent did can be taken back, the newest first. */
export function sinceChoices(now: Ms): SinceChoice[] {
  const minute = Math.floor(now / 60_000) * 60_000
  const one = (id: string, note: string, at: Ms): SinceChoice => ({ id, name: sinceSaid(at, now), note, at })
  return [
    one('hour', 'An hour ago', minute - HOUR),
    one('hours', '3 hours ago', minute - 3 * HOUR),
    ...(minute >= atHour(now, MORNING) ? [one('morning', 'Since this morning', atHour(now, MORNING))] : []),
    one('today', 'All of today', atHour(now, 0)),
    one('yesterday', 'Yesterday and today', atHour(now, 0, -1)),
  ]
}
