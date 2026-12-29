import { afterEach, describe, expect, test } from 'vitest'
import { daysTo, later } from '../../parts/days.ts'
import { madeUp } from '../../gallery/made-up.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { Group } from '../issues/arrange.ts'
import { byDay, monthShown, SHOWN, weekShown } from './by-day.ts'

const [like] = madeUp
if (!like) throw new Error('There is no made-up issue.')
const issue = (id: string, due_on: string | null): IssueRow => ({ ...like, id, due_on })
const group = (rows: IssueRow[], id = 'nothing'): Group => ({ id, of: { by: 'nothing' }, rows })
const ids = (rows: readonly IssueRow[]) => rows.map(({ id }) => id)

const own = process.env['TZ']
afterEach(() => {
  if (own === undefined) delete process.env['TZ']
  else process.env['TZ'] = own
})

describe('the weeks that a month is shown with', () => {
  /** The first day that shows, and whether all of the month does. */
  const shown = (day: string, begins: 'sun' | 'mon' | 'sat') => {
    const from = monthShown(day, begins)
    const last = later(from, { days: SHOWN - 1 })
    const [first, next] = [`${day.slice(0, 7)}-01`, later(`${day.slice(0, 7)}-01`, { months: 1 })]
    expect(from <= first && last >= later(next, { days: -1 }), `${day}, ${begins}`).toBe(true)
    expect(daysTo(first, from), `${day}, ${begins}`).toBeLessThan(7)
    return from
  }

  test('months that need four, five and six weeks', () => {
    // February 2026 begins on a Sunday and has 28 days.
    expect(shown('2026-02-14', 'sun')).toBe('2026-02-01')
    expect(shown('2026-02-14', 'mon')).toBe('2026-01-26')
    expect(shown('2026-12-26', 'sun')).toBe('2026-11-29')
    expect(shown('2026-12-26', 'mon')).toBe('2026-11-30')
    expect(shown('2026-12-26', 'sat')).toBe('2026-11-28')
    // August 2026 begins on a Saturday.
    expect(shown('2026-08-31', 'sun')).toBe('2026-07-26')
  })

  test('every month of ten years shows whole, whatever day a week begins with', () => {
    for (let day = '2024-01-31'; day < '2034-01'; day = later(day, { months: 1 })) {
      for (const begins of ['sun', 'mon', 'sat'] as const) shown(day, begins)
    }
  })
})

test('an issue stands on the day that it is due, in the order of its groups', () => {
  const days = byDay([group([issue('TST-2', '2026-12-28'), issue('TST-3', null)], 'a'), group([issue('TST-1', '2026-12-28'), issue('TST-4', '2026-12-30')], 'b')], '2026-12-27', 7)
  expect(days.map(({ day }) => day)).toEqual(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
  expect(days.map(({ issues }) => ids(issues))).toEqual([[], ['TST-2', 'TST-1'], [], ['TST-4'], [], [], []])
})

test('an issue that is due on a day that isn’t shown is nowhere', () => {
  const groups = [group([issue('TST-1', '2026-11-28'), issue('TST-2', '2027-01-10'), issue('TST-3', '2026-11-29'), issue('TST-4', '2027-01-09')])]
  expect(byDay(groups, '2026-11-29', SHOWN).flatMap(({ issues }) => ids(issues))).toEqual(['TST-3', 'TST-4'])
})

test('of many on one day the first ones show, and the others are counted', () => {
  const on = (count: number) => [group(Array.from({ length: count }, (_, i) => issue(`TST-${String(i + 1)}`, '2026-12-28')))]
  const said = (count: number, most: number) => byDay(on(count), '2026-12-28', 1, most).map(({ issues, more }) => [issues.length, more])[0]
  expect(said(3, 3)).toEqual([3, 0])
  // The line that says how many more there are takes the place of one.
  expect(said(4, 3)).toEqual([2, 2])
  expect(said(14, 3)).toEqual([2, 12])
  expect(said(2, 1)).toEqual([0, 2])
  expect(said(1, 1)).toEqual([1, 0])
  expect(byDay(on(14), '2026-12-28', 1)[0]?.issues).toHaveLength(14)
})

test('no day is lost or twice where the clocks change, at the end of a year or in February', () => {
  for (const zone of ['Europe/Vienna', 'America/New_York', 'America/Santiago', 'Pacific/Apia', 'UTC']) {
    process.env['TZ'] = zone
    for (const from of ['2026-03-22', '2026-10-18', '2026-12-20', '2028-02-20', '2026-09-01', '2011-12-25']) {
      const days = byDay([], from, SHOWN).map(({ day }) => day)
      expect(new Set(days).size, zone).toBe(SHOWN)
      expect(days.map((day) => daysTo(day, from)), zone).toEqual(days.map((_, i) => i))
    }
  }
  expect(byDay([], '2028-02-28', 3).map(({ day }) => day)).toEqual(['2028-02-28', '2028-02-29', '2028-03-01'])
  expect(byDay([], '2026-02-28', 2).map(({ day }) => day)).toEqual(['2026-02-28', '2026-03-01'])
})

test('it doesn’t change what it is given', () => {
  const rows = Object.freeze([issue('TST-2', '2026-12-28'), issue('TST-1', '2026-12-28')]) as unknown as IssueRow[]
  byDay([group(rows)], '2026-12-28', 1, 1)
  expect(ids(rows)).toEqual(['TST-2', 'TST-1'])
})

test('a week begins as in the region, over the end of the year and where the clocks change too', () => {
  expect((['sun', 'mon', 'sat'] as const).map((begins) => weekShown('2027-01-01', begins))).toEqual(['2026-12-27', '2026-12-28', '2026-12-26'])
  expect((['sun', 'mon', 'sat'] as const).map((begins) => weekShown('2026-03-29', begins))).toEqual(['2026-03-29', '2026-03-23', '2026-03-28'])
})
