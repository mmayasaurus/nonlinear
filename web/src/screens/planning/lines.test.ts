import { expect, test } from 'vitest'
import { columns, lines, whenFinished } from './lines.ts'
import type { Flow, FlowPoint, NoPace, Pace } from './made-of.ts'

const sum = (issues: number, points = issues * 2, without = 0) => ({ issues, points, without })
const point = (day: string, all: number, begun: number | null, done: number): FlowPoint => ({
  day, all: sum(all), begun: begun === null ? null : sum(begun), done: sum(done),
})
const flow = (points: FlowPoint[], more: Partial<Flow> = {}): Flow => ({ points, begun_known_from: null, emptied: 0, ...more })
const some = flow([point('2026-12-01', 10, 0, 0), point('2026-12-08', 12, 3, 4), point('2026-12-15', 12, 2, 9)])

test('what has begun stands on what is done, and each line says its own number', () => {
  const [all, begun, done] = lines(some, 'issues')
  expect(all).toEqual({ id: 'all', name: 'in all', high: [10, 12, 12], says: 12 })
  expect(begun).toEqual({ id: 'begun', name: 'begun', high: [0, 7, 11], says: 2 })
  expect(done).toEqual({ id: 'done', name: 'done', high: [0, 4, 9], says: 9 })
})

test('points are the sum of the estimates', () => {
  expect(lines(some, 'points').map(({ high, says }) => [high.at(-1), says])).toEqual([[24, 24], [22, 4], [18, 18]])
  expect(columns(some, 'points').map(({ at }) => at.at(-1))).toEqual([24, 4, 18, 2])
})

test('a day on which it isn’t known what had begun has no number for it, and never 0', () => {
  const partly = flow([point('2026-12-01', 10, null, 2), point('2026-12-08', 12, 3, 4)], { begun_known_from: '2026-12-05' })
  expect(lines(partly, 'issues').find(({ id }) => id === 'begun')?.high).toEqual([null, 7])
  const [all, begun, done, rest] = columns(partly, 'issues')
  expect([all?.at, done?.at]).toEqual([[10, 12], [2, 4]])
  expect(begun?.at).toEqual([null, 3])
  // What hasn't begun isn't known either then.
  expect(rest?.at).toEqual([null, 5])
})

test('the four numbers of a day come to each other', () => {
  const [all, begun, done, rest] = columns(some, 'issues')
  for (const i of [0, 1, 2]) expect((begun?.at[i] ?? 0) + (done?.at[i] ?? 0) + (rest?.at[i] ?? 0)).toBe(all?.at[i])
})

test('without a single day there are lines and no numbers', () => {
  expect(lines(flow([]), 'issues').map(({ high, says }) => [high, says])).toEqual([[[], null], [[], null], [[], null]])
})

const today = '2026-12-16'
const said = (pace: Pace | NoPace) => {
  const { before, day, after } = whenFinished(pace, today)
  return `${before}${day}${after}`
}

test('when it is finished is said with two days, and with what they are worked out from', () => {
  expect(said({ weeks: 8, early: '2027-01-12', late: '2027-02-14' })).toBe('If it goes on like the last 8 weeks, it is finished between January 12 and February 14.')
  expect(said({ weeks: 3, early: '2027-01-12', late: '2027-01-12' })).toBe('If it goes on like the last 3 weeks, it is finished around January 12.')
  // Far away the year is said too.
  expect(said({ weeks: 8, early: '2027-01-12', late: '2027-11-02' })).toBe('If it goes on like the last 8 weeks, it is finished between January 12 and November 2, 2027.')
  expect(said({ weeks: 8, early: '2027-01-12', late: null })).toBe('If it goes on like the last 8 weeks, it is finished on January 12 at the earliest. In the slowest two of them nothing got done, so there is no latest day.')
})

test('each reason why there is no day has a sentence of its own, and none of them names a day', () => {
  const none: NoPace[] = ['nothing_left', { too_short: { weeks: 0 } }, { too_short: { weeks: 1 } }, { too_short: { weeks: 2 } }, { more_comes_than_goes: { in_: 5.25, out: 3 } }]
  const all = none.map(said)
  expect(all).toEqual([
    'Everything in it is done.',
    'It is too early to say when it is finished: not one whole week has gone by.',
    'It is too early to say when it is finished: only 1 whole week has gone by.',
    'It is too early to say when it is finished: only 2 whole weeks have gone by.',
    'More is added than gets done: 5.3 issues a week come in, and 3 are finished. So nobody can say when it ends.',
  ])
  for (const one of all) expect(one).not.toMatch(/January|February|December|\d{4}/)
  expect(none.map((one) => whenFinished(one, today).day)).toEqual(['', '', '', '', ''])
})
