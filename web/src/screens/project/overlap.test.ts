import { expect, test } from 'vitest'
import type { PlannedProject } from '../planning/made-of.ts'
import { monthsIn, overlaps, waitsFor } from './overlap.ts'

const project = (id: number, starts_on: string | null, due_on: string | null, state = 'started', waits_for: number[] = []) => ({ project: { id, starts_on, due_on, state }, waits_for }) as unknown as PlannedProject
const mine = (starts: string | null, ...waits: number[]) => project(1, starts, null, 'planned', waits)

test('a project that would begin before the other one ends says by how many days', () => {
  const other = project(2, null, '2027-01-29')
  expect(overlaps(mine('2027-01-18', 2), [other])[0]).toMatchObject({ days: 11, starts: '2027-01-18', ends: '2027-01-29' })
  // On the day on which the other one ends it can begin, and after it anyway.
  expect(overlaps(mine('2027-01-29', 2), [other])).toEqual([])
  expect(overlaps(mine('2027-02-01', 2), [other])).toEqual([])
  // One that it doesn't wait for is none of its business.
  expect(overlaps(mine('2027-01-18'), [other])).toEqual([])
})

test('without days nobody can tell', () => {
  expect(overlaps(mine(null, 2), [project(2, null, '2027-01-29')])).toEqual([])
  expect(overlaps(mine('2027-01-18', 2), [project(2, '2026-12-01', null)])).toEqual([])
})

test('a project that is over holds nobody back', () => {
  for (const state of ['completed', 'canceled']) {
    expect(overlaps(mine('2027-01-18', 2), [project(2, null, '2027-01-29', state)])).toEqual([])
    expect(waitsFor(mine('2027-01-18', 2), [project(2, null, '2027-01-29', state)])).toEqual([])
  }
  expect(waitsFor(mine('2027-01-18', 2), [project(2, null, '2027-01-29', 'paused')])).toHaveLength(1)
})

test('only one that hasn’t begun is told that it begins too early', () => {
  for (const state of ['started', 'paused', 'completed', 'canceled']) expect(overlaps(project(1, '2026-12-01', null, state, [2]), [project(2, null, '2027-01-29')])).toEqual([])
})

test('both run together from the later start until the earlier end', () => {
  const other = project(2, null, '2027-01-29')
  expect(overlaps(project(1, '2027-01-05', '2027-01-20', 'planned', [2]), [other])[0]).toMatchObject({ days: 24, from: '2027-01-05', together: 15 })
  expect(overlaps(project(1, '2027-01-05', '2027-02-20', 'planned', [2]), [other])[0]).toMatchObject({ days: 24, from: '2027-01-05', together: 24 })
  // Without an end nobody knows that it ends before.
  expect(overlaps(mine('2027-01-05', 2), [other])[0]).toMatchObject({ days: 24, from: '2027-01-05', together: 24 })
  // If the other one begins later, both run together only from then on.
  const laterOther = project(2, '2027-01-20', '2027-01-29')
  expect(overlaps(project(1, '2027-01-18', '2027-01-18', 'planned', [2]), [laterOther])[0]).toMatchObject({ days: 11, together: 0 })
  expect(overlaps(project(1, '2027-01-18', '2027-03-12', 'planned', [2]), [laterOther])[0]).toMatchObject({ days: 11, from: '2027-01-20', together: 9 })
  expect(overlaps(project(1, '2027-01-18', '2027-01-25', 'planned', [2]), [laterOther])[0]).toMatchObject({ days: 11, from: '2027-01-20', together: 5 })
  // If this one ends before the other one even begins, it still has to move, and they share no day.
  expect(overlaps(project(1, '2027-01-10', '2027-01-18', 'planned', [2]), [laterOther])[0]).toMatchObject({ days: 19, from: '2027-01-20', together: 0 })
})

test('every overlap is shown, the one that ends last first', () => {
  const all = [project(2, null, '2027-01-20'), project(3, null, '2027-02-10'), project(4, null, '2027-01-29')]
  expect(overlaps(mine('2027-01-18', 2, 3, 4), all)).toMatchObject([
    { days: 23, other: { project: { id: 3 } } },
    { days: 11, other: { project: { id: 4 } } },
    { days: 2, other: { project: { id: 2 } } },
  ])
})

test('each month is named where it begins', () => {
  expect(monthsIn('2026-12-14', '2027-03-22')).toEqual(['2026-12-14', '2027-01-01', '2027-02-01', '2027-03-01'])
  expect(monthsIn('2026-12-01', '2026-12-31')).toEqual(['2026-12-01'])
  expect(monthsIn('0099-12-14', '0100-01-02')).toEqual(['0099-12-14', '0100-01-01'])
  expect(monthsIn('9999-12-01', '9999-12-31')).toEqual(['9999-12-01'])
})
