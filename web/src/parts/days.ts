import {
  CalendarDate,
  endOfMonth as lastOf,
  getDayOfWeek,
  parseDate,
  startOfMonth,
  startOfWeek,
  type DateDuration,
} from '@internationalized/date'

// A day has no time and no place, so no time zone may move it. The core keeps it as
// "2026-12-26", and it stays that here. Two of them compare like any text.

/** Which day it is here at a time in UTC milliseconds. */
export function dayAt(now: number): string {
  const here = new Date(now)
  return new CalendarDate(here.getFullYear(), here.getMonth() + 1, here.getDate()).toString()
}

/** So much later. A month after January 31 is the last day of February. */
export function later(day: string, by: DateDuration): string {
  return parseDate(day).add(by).toString()
}

export function endOfMonth(day: string): string {
  return lastOf(parseDate(day)).toString()
}

/** Sunday is zero. */
export function weekdayOf(day: string): number {
  return getDayOfWeek(parseDate(day), 'en-US', 'sun')
}

/** The next Sunday, and on a Sunday the day itself. */
export function sunday(day: string): string {
  return later(day, { days: 6 - getDayOfWeek(parseDate(day), 'en-US', 'mon') })
}

/** The end of its week: the next Friday, and on a Friday the day itself. */
export function friday(day: string): string {
  const sinceSaturday = getDayOfWeek(parseDate(day), 'en-US', 'sat')
  return later(day, { days: 6 - sinceSaturday })
}

/** The Monday after a day. After a Monday it is the one of the next week. */
export function nextMonday(day: string): string {
  return later(day, { days: 7 - getDayOfWeek(parseDate(day), 'en-US', 'mon') })
}

/** How many days there are from `today` to `day`. */
export function daysTo(day: string, today: string): number {
  return parseDate(day).compare(parseDate(today))
}

/** "today", "tomorrow", "in 5 days", "2 days ago" */
export function away(day: string, today: string): string {
  const days = daysTo(day, today)
  const near = ({ 0: 'today', 1: 'tomorrow', '-1': 'yesterday' } as Record<number, string>)[days]
  return near ?? (days > 0 ? `in ${String(days)} days` : `${String(-days)} days ago`)
}

const full = new Intl.DateTimeFormat('en-US', { dateStyle: 'full', timeZone: 'UTC' })

/** "Thursday, December 31, 2026" */
export function inFull(day: string): string {
  return full.format(parseDate(day).toDate('UTC'))
}

const weekdays = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const
const aSunday = new CalendarDate(2026, 12, 27)

/** The day that a week begins with in a region, such as "en-AT". */
export function weekBegins(region: string): (typeof weekdays)[number] {
  return weekdays[(7 - getDayOfWeek(aSunday, region)) % 7] ?? 'sun'
}

/** How days in numbers are written in a region. */
export interface Order {
  /** "3/4" is April 3, and not March 4. */
  isDayFirst: boolean
  /** "3.4." is a day too, also without its year. */
  hasDots: boolean
}

/** The system has an English for some regions only. For all others, such as Egypt or Vietnam,
    it says what is usual in America. So the region's own language is asked too. */
export function orderIn(locale: string): Order {
  const { region } = new Intl.Locale(locale)
  // Without its script: with it, Puerto Rico and Panama would have the day first.
  const own = region === undefined ? locale : `${new Intl.Locale(`und-${region}`).maximize().language}-${region}`
  const written = [locale, own].map((one) =>
    new Intl.DateTimeFormat(one, { day: 'numeric', month: 'numeric' }).formatToParts(),
  )
  const isDayFirst = written.some(
    (parts) => parts.find(({ type }) => type === 'day' || type === 'month')?.type === 'day',
  )
  return { isDayFirst, hasDots: isDayFirst && written.flat().some(({ value }) => value.includes('.')) }
}

/** The last day of the six weeks that the month of a day is shown with. */
export function lastShown(day: string, region: string): string {
  return startOfWeek(startOfMonth(parseDate(day)), region).add({ days: 6 * 7 - 1 }).toString()
}
