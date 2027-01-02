import { expect, test } from 'vitest'
import { plannedUntil } from './until.ts'

const cycle = (number: number, ends_on: string, state: 'over' | 'running' | 'next' = 'next') => ({ number, ends_on, state })
// Monday to Sunday.
const plan = [cycle(3, '2026-12-27', 'over'), cycle(4, '2027-01-03', 'running'), cycle(5, '2027-01-10'), cycle(6, '2027-01-17'), cycle(40, '2027-09-12')]
const weekly = { weeks: 1, weekday: 1 }

test('the date of a typed number is the last day that it plans', () => {
  const until = (ahead: number) => plannedUntil(plan, weekly, { ...weekly, ahead })
  // Those that are there keep their days.
  expect(until(1)).toBe('2027-01-10')
  expect(until(40)).toBe('2027-10-10')
  expect(until(40_000)).toBe('2793-08-15')
  expect(until(4_000_000)).toBeNull()
  expect(until(Number.MAX_SAFE_INTEGER)).toBeNull()
  expect(plannedUntil([], weekly, { ...weekly, ahead: 4 })).toBeUndefined()
})

test('another length or start day begins after the running cycle', () => {
  expect(plannedUntil(plan, weekly, { weeks: 13, weekday: 1, ahead: 2 })).toBe('2027-07-04')
  // From Monday to the next Wednesday is a short one.
  expect(plannedUntil(plan, weekly, { weeks: 1, weekday: 3, ahead: 2 })).toBe('2027-01-12')
})
