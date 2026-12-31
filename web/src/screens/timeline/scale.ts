import { parseDate, startOfWeek } from '@internationalized/date'
import { dayInWords } from '../../parts/ago.tsx'
import { daysTo, later } from '../../parts/days.ts'
import type { Begins } from '../calendar/by-day.ts'

/** How many pixels a day has. */
export const PIXELS = { week: 32, month: 10, quarter: 4 } as const
export type Zoom = keyof typeof PIXELS

/** How far after today the middle is at first, as a share of all days that show. What comes is more
    than what was, and the more so the longer the time is. */
const AHEAD: Readonly<Record<Zoom, number>> = { week: 0.09, month: 0.23, quarter: 0.42 }

/** The day in the middle before anybody has turned the page. */
export function middleAt(today: string, zoom: Zoom, width: number): string {
  return later(today, { days: Math.floor((width / PIXELS[zoom]) * AHEAD[zoom]) })
}

/** The day in the middle after a step back or on: by a week, a month or a quarter of a year. */
export function turned(middle: string, zoom: Zoom, by: 1 | -1): string {
  return later(middle, zoom === 'week' ? { days: 7 * by } : { months: (zoom === 'month' ? 1 : 3) * by })
}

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

export interface Heading {
  day: string
  words: string
  left: number
}

/** So much room a name needs: a month with its year, and one without it. At the right edge a piece
    of it is enough. */
const [WITH_YEAR, NAME, PIECE] = [120, 80, 34]

/** The names of the months, each where it begins. The first one stands at the left if it began
    before, and is left out if only a few days of it are seen. The first one with room for it says
    its year. */
export function monthsIn(scale: Scale): Heading[] {
  const { first, last } = shownIn(scale)
  const all: { day: string; left: number }[] = [{ day: `${first.slice(0, 7)}-01`, left: 0 }]
  for (let day = later(`${first.slice(0, 7)}-01`, { months: 1 }); day <= last; day = later(day, { months: 1 })) {
    const left = leftOf(day, scale)
    if (left <= scale.width - PIECE) all.push({ day, left })
  }
  const roomOf = (i: number) => (all[i + 1]?.left ?? Infinity) - (all[i]?.left ?? 0)
  if (roomOf(0) < NAME) all.shift()
  const withYear = all.findIndex((_, i) => roomOf(i) >= WITH_YEAR)
  return all.map(({ day, left }, i) => {
    const month = dayInWords(day, day, 'plain').split(' ')[0] ?? ''
    return { day, left, words: i === withYear ? `${month} ${day.slice(0, 4)}` : month }
  })
}

/** "December to February", or one month with its year. */
export function monthsSaid(scale: Scale): string {
  const all = monthsIn(scale)
  const name = ({ words }: Heading) => words.split(' ')[0] ?? ''
  const [one, other] = [all[0], all.at(-1)]
  if (!one || !other) return ''
  return one === other ? one.words : `${name(one)} to ${name(other)}`
}

/** What stands above the days: the months, or in the zoom `week` the day on which each week begins. */
export function headingsIn(scale: Scale, zoom: Zoom, begins: Begins): Heading[] {
  if (zoom !== 'week') return monthsIn(scale)
  const all = weeksIn(scale, begins).map((day) => ({ day, left: leftOf(day, scale) })).filter(({ left }) => left <= scale.width - PIECE)
  // The week that began before has the first day of which all shows, if there is room for it.
  const { first } = shownIn(scale)
  const day = leftOf(first, scale) < 0 ? later(first, { days: 1 }) : first
  const left = leftOf(day, scale)
  if ((all[0]?.left ?? Infinity) - left >= WITH_YEAR) all.unshift({ day, left })
  return all.map(({ day, left }) => ({ day, left, words: dayInWords(day, day, 'plain') }))
}

/** The days that have their number: all, the first one of each week, or none. */
export function numbersIn(scale: Scale, zoom: Zoom, begins: Begins): string[] {
  if (zoom === 'quarter') return []
  if (zoom === 'month') return weeksIn(scale, begins)
  const { first, last } = shownIn(scale)
  return Array.from({ length: daysTo(last, first) + 1 }, (_, i) => later(first, { days: i })).filter((day) => leftOf(day, scale) >= 0)
}

/** The days on which a thin line goes down: where a week begins, or a month if there are many. */
export function cutsIn(scale: Scale, zoom: Zoom, begins: Begins): string[] {
  if (zoom !== 'quarter') return weeksIn(scale, begins)
  const { first, last } = shownIn(scale)
  const all: string[] = []
  for (let day = `${first.slice(0, 7)}-01`; day <= last; day = later(day, { months: 1 })) if (day >= first) all.push(day)
  return all
}

export interface RailBounds {
  start: string
  end: string
}

export interface Rail extends RailBounds {
  /** Thumb start as a fraction [0..1] of the track. */
  left: number
  /** Thumb width as a fraction [0.08..1] of the track. */
  size: number
  /** Earliest and latest valid middle day along the rail. */
  minMiddle: string
  maxMiddle: string
  /** Days between `minMiddle` and `maxMiddle`. */
  travel: number
  /** Current offset in days from `minMiddle`. */
  offset: number
  startLabel: string
  endLabel: string
}

const RAIL_PAD: Readonly<Record<Zoom, number>> = { week: 21, month: 45, quarter: 90 }
const shortMonth = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' })
const shortMonthYear = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' })

function railLabel(day: string, withYear: boolean): string {
  const date = Date.parse(`${day}T12:00Z`)
  return (withYear ? shortMonthYear : shortMonth).format(date)
}

/** The horizontal scrollbar range and thumb geometry for the timeline dates. */
export function railOf(
  spans: readonly { from: string | null; to: string | null }[],
  today: string,
  scale: Scale,
  zoom: Zoom,
  bounds?: RailBounds,
): Rail {
  let earliest = today
  let latest = today
  for (const { from, to } of spans) {
    if (to === null) continue
    const first = from ?? to
    if (first < earliest) earliest = first
    if (to > latest) latest = to
  }
  const pad = RAIL_PAD[zoom]
  const shown = shownIn(scale)
  const paddedStart = later(earliest, { days: -pad })
  const paddedEnd = later(latest, { days: pad })
  const start = bounds ? bounds.start : paddedStart < shown.first ? paddedStart : shown.first
  const end = bounds ? bounds.end : paddedEnd > shown.last ? paddedEnd : shown.last
  const visibleDays = Math.max(1, scale.width / scale.pixels)
  const half = Math.floor(visibleDays / 2)
  const minMiddle = later(start, { days: half })
  const rawMax = later(end, { days: -half })
  const maxMiddle = rawMax < minMiddle ? minMiddle : rawMax
  const totalDays = Math.max(visibleDays, daysTo(end, start) + 1)
  const size = Math.min(1, Math.max(0.08, visibleDays / totalDays))
  const travel = Math.max(0, daysTo(maxMiddle, minMiddle))
  const offset = Math.min(travel, Math.max(0, daysTo(scale.middle, minMiddle)))
  const ratio = travel === 0 ? 0 : offset / travel
  const withYear = daysTo(end, start) > 330
  return {
    start,
    end,
    left: ratio * (1 - size),
    size,
    minMiddle,
    maxMiddle,
    travel,
    offset,
    startLabel: railLabel(start, withYear),
    endLabel: railLabel(end, withYear),
  }
}

/** Middle day when the user clicks along the track at `ratio` in [0..1]. */
export function railMiddleAt(rail: Rail, ratio: number): string {
  if (rail.travel === 0 || rail.size >= 1) return rail.minMiddle
  const target = Math.min(1, Math.max(0, (ratio - rail.size / 2) / (1 - rail.size)))
  return later(rail.minMiddle, { days: Math.round(target * rail.travel) })
}

/** Middle day after dragging the thumb by `deltaPx` pixels across a track of `trackWidth` pixels. */
export function railMiddleBy(rail: Rail, startMiddle: string, deltaPx: number, trackWidth: number): string {
  const movablePx = trackWidth * (1 - rail.size)
  if (rail.travel === 0 || movablePx <= 0) return startMiddle
  const deltaDays = Math.round((deltaPx / movablePx) * rail.travel)
  const next = later(startMiddle, { days: deltaDays })
  if (next < rail.minMiddle) return rail.minMiddle
  if (next > rail.maxMiddle) return rail.maxMiddle
  return next
}
