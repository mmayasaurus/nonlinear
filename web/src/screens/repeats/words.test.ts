import { expect, test } from 'vitest'
import type { Every } from '../planning/made-of.ts'
import { beginOn, everyFrom, repeatWords, timeWords, turnWords, typedTimes, unitOf, usualRepeat } from './words.ts'

const said = (every: Every, each = 1, at = '08:00') => repeatWords({ every, each, at })

test.each<[string, Every, number?, string?]>([
  ['Every day at 8:00 AM', 'day'],
  ['Every third day at 8:00 AM', 'day', 3],
  ['Every weekday at 9:00 AM', 'weekday', 1, '09:00'],
  ['Every Monday at 8:00 AM', { week: [1] }],
  ['Every second Monday at 8:00 AM', { week: [1] }, 2],
  ['Every Monday, Wednesday and Friday at 8:00 AM', { week: [1, 3, 5] }],
  ['Monday and Thursday of every second week at 8:00 AM', { week: [1, 4] }, 2],
  ['Every weekday at 8:00 AM', { week: [1, 2, 3, 4, 5] }],
  ['Weekdays of every second week at 8:00 AM', { week: [1, 2, 3, 4, 5] }, 2],
  ['Every Sunday, Monday, Tuesday, Wednesday and Thursday at 8:00 AM', { week: [0, 1, 2, 3, 4] }],
  ['Every day at 8:00 AM', { week: [0, 1, 2, 3, 4, 5, 6] }],
  ['The first Monday of each month', { month_weekday: { nth: 1, weekday: 1 } }, 1, '00:00'],
  ['The last Friday of every third month at 5:30 PM', { month_weekday: { nth: -1, weekday: 5 } }, 3, '17:30'],
  ['The last day of each month', { month_day: 31 }, 1, '00:00'],
  ['The 30th of each month at 8:00 AM', { month_day: 30 }],
  ['Every year on February 29 at 8:00 AM', { year: { month: 2, day: 29 } }],
])('%s', (words, every, each, at) => {
  expect(said(every, each, at)).toBe(words)
})

test.each([
  ['8', ['08:00', '20:00']],
  ['8:10', ['08:10', '20:10']],
  ['8:10 pm', ['20:10']],
  ['12am', ['00:00']],
  ['12', ['00:00', '12:00']],
  ['20:10', ['20:10']],
  ['0:05', ['00:05']],
  ['25', []],
  ['8:60', []],
  ['20 pm', []],
  ['soon', []],
])('a time typed as “%s”', (typed, times) => {
  expect(typedTimes(typed)).toEqual(times)
})

test('noon and midnight have their names', () => {
  expect(['00:00', '12:00', '13:05'].map(timeWords)).toEqual(['12:00 AM', '12:00 PM', '1:05 PM'])
})

test('another unit begins with the day from which it counts', () => {
  expect((['day', 'weekday', 'week', 'month', 'year'] as const).map((unit) => everyFrom(unit, '2026-12-28'))).toEqual(['day', 'weekday', { week: [1] }, { month_day: 28 }, { year: { month: 12, day: 28 } }])
  expect((['day', 'weekday', 'week', 'month', 'year'] as const).map((unit) => unitOf(everyFrom(unit, '2026-12-28')))).toEqual(['day', 'weekday', 'week', 'month', 'year'])
  expect(unitOf({ month_weekday: { nth: 1, weekday: 1 } })).toBe('month')
})

test('another first day only changes what comes once a year', () => {
  const weekly = usualRepeat('2026-12-16')
  expect(weekly).toMatchObject({ first_on: '2026-12-17', repeat: { every: { week: [4] }, each: 1 }, turns: [] })
  expect(beginOn(weekly, '2026-12-28').repeat).toEqual(weekly.repeat)
  const yearly = { ...weekly, repeat: { ...weekly.repeat, every: everyFrom('year', '2026-12-17') } }
  expect(beginOn(yearly, '2027-01-04').repeat.every).toEqual({ year: { month: 1, day: 4 } })
})

test('who gets it', () => {
  expect(turnWords([])).toBe('Any available agent can claim it.')
  expect(turnWords(['agent-a'])).toBe('agent-a gets every issue.')
  expect(turnWords(['owner'])).toBe('You get every issue.')
  expect(turnWords(['agent-a', 'agent-b'])).toBe('agent-a gets the first issue, agent-b the second.')
  expect(turnWords(['owner', 'agent-a', 'agent-b', 'agent-c'])).toBe('You get the first issue, agent-a the second, agent-b the third, and so on.')
  expect(turnWords(['owner', 'agent-a', 'agent-b'])).toBe('You get the first issue, agent-a the second, agent-b the third.')
  expect(turnWords(['agent-a', 'owner'])).toBe('agent-a gets the first issue, you the second.')
})
