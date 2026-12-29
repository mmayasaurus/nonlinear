import { parseDate, startOfWeek } from '@internationalized/date'
import { dayInWords } from '../../parts/ago.tsx'
import { daysTo, later } from '../../parts/days.ts'
import type { Begins } from '../calendar/by-day.ts'

/** How many pixels a day has. */
export const PIXELS = { week: 32, month: 10, quarter: 4 } as const
export type Zoom = keyof typeof PIXELS

/** Which days can be seen. It goes by the one in the middle, so that this one stays where it is
    when the zoom or the window changes. */
export interface Scale {
  middle: string
  /** In pixels, of what shows the days. */
  width: number
  pixels: number
}

/** Where a day begins, in pixels from the left. It ends where the next one begins. */
export function leftOf(day: string, { middle, width, pixels }: Scale): number {
  return width / 2 + (daysTo(day, middle) - 0.5) * pixels
}

/** The first and the last day that can be seen, also if it is only a part of them. */
export function shownIn(scale: Scale): { first: string; last: string } {
  const { middle, width, pixels } = scale
  const days = Math.ceil((width / 2 - pixels / 2) / pixels)
  return { first: later(middle, { days: -Math.max(0, days) }), last: later(middle, { days: Math.max(0, days) }) }
}

/** The days on which a week begins. */
export function weeksIn(scale: Scale, begins: Begins): string[] {
  const { first, last } = shownIn(scale)
  const all: string[] = []
  for (let day = startOfWeek(parseDate(first), 'en-US', begins).toString(); day <= last; day = later(day, { days: 7 })) if (day >= first) all.push(day)
  return all
}

export interface MonthName {
  day: string
  words: string
  left: number
}

/** So much room a month's name needs, with its year. */
const NAME = 120

/** The names of the months, each where it begins. The first one says its year, and stands at the
    left if it began before. If only a few days of it are seen, the next one is the first. */
export function monthsIn(scale: Scale): MonthName[] {
  const { first, last } = shownIn(scale)
  const all: { day: string; left: number }[] = [{ day: `${first.slice(0, 7)}-01`, left: 0 }]
  for (let day = later(`${first.slice(0, 7)}-01`, { months: 1 }); day <= last; day = later(day, { months: 1 })) all.push({ day, left: leftOf(day, scale) })
  if (all.length > 1 && (all[1]?.left ?? 0) < NAME) all.shift()
  return all.map(({ day, left }, i) => {
    const month = dayInWords(day, day, 'plain').split(' ')[0] ?? ''
    return { day, left, words: i === 0 ? `${month} ${day.slice(0, 4)}` : month }
  })
}

/** "December to February", or one month with its year. */
export function monthsSaid(scale: Scale): string {
  const all = monthsIn(scale)
  const [one, other] = [all[0], all.at(-1)]
  if (!one || !other || one === other) return one?.words ?? ''
  return `${one.words.split(' ')[0] ?? ''} to ${other.words}`
}
