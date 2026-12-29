import { parseDate, startOfMonth, startOfWeek } from '@internationalized/date'
import { later, type weekBegins } from '../../parts/days.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { Group } from '../issues/arrange.ts'

/** The day that a week begins with, as `weekBegins` says it for a region. */
export type Begins = ReturnType<typeof weekBegins>

/** What the calendar shows at once. */
export type CalendarZoom = 'month' | 'week'

/** The first day of the week in which a day is. */
export function weekShown(day: string, begins: Begins): string {
  return startOfWeek(parseDate(day), 'en-US', begins).toString()
}

/** Always six weeks, so that nothing jumps from month to month. */
export const SHOWN = 6 * 7

export interface OneDay {
  day: string
  /** The first ones of those that are due on it, in the order of the view. */
  issues: IssueRow[]
  /** How many more there are. */
  more: number
}

/** The first of the days that the month of a day is shown with. */
export function monthShown(day: string, begins: Begins): string {
  return startOfWeek(startOfMonth(parseDate(day)), 'en-US', begins).toString()
}

/** The same groups are asked about week by week, so they are gone through only once. */
const sorted = new WeakMap<readonly Group[], ReadonlyMap<string, IssueRow[]>>()

function dues(groups: readonly Group[]): ReadonlyMap<string, IssueRow[]> {
  const there = sorted.get(groups)
  if (there) return there
  const days = new Map<string, IssueRow[]>()
  for (const { rows } of groups) {
    for (const row of rows) {
      if (row.due_on === null) continue
      const its = days.get(row.due_on)
      if (its) its.push(row)
      else days.set(row.due_on, [row])
    }
  }
  sorted.set(groups, days)
  return days
}

/** So many days from one on, each with the issues that are due on it. With `most`, a day has
    no more lines than that: of more issues the last line says how many others there are. */
export function byDay(groups: readonly Group[], from: string, days: number, most = Infinity): OneDay[] {
  const all = dues(groups)
  return Array.from({ length: days }, (_, i) => {
    const day = later(from, { days: i })
    const its = all.get(day) ?? []
    const shown = its.length <= most ? its.length : Math.max(0, most - 1)
    return { day, issues: its.slice(0, shown), more: its.length - shown }
  })
}
