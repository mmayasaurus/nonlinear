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

/** The end of its week: the next Friday, and on a Friday the day itself. */
export function friday(day: string): string {
  const sinceSaturday = getDayOfWeek(parseDate(day), 'en-US', 'sat')
  return later(day, { days: 6 - sinceSaturday })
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

/** Whether "3/4" is April 3 in a region. In "en-US" it is March 4. */
export function isDayFirst(region: string): boolean {
  const parts = new Intl.DateTimeFormat(region, { day: 'numeric', month: 'numeric' }).formatToParts()
  return parts.find(({ type }) => type === 'day' || type === 'month')?.type === 'day'
}

/** The last day of the six weeks that the month of a day is shown with. */
export function lastShown(day: string, region: string): string {
  return startOfWeek(startOfMonth(parseDate(day)), region).add({ days: 6 * 7 - 1 }).toString()
}
