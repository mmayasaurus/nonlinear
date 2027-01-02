import { expect, test } from 'vitest'
import { columns, lines, readOn, whenFinished } from './lines.ts'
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
const usual = { today, first: '2026-11-30', needs: 3, all: 15 }
const said = (pace: Pace | NoPace, more: Partial<typeof usual> = {}) => {
  const { before, strong, after } = whenFinished(pace, { ...usual, ...more })
  return `${before}${strong}${after}`
}
const some_ = (count: number) => Array.from({ length: count }, (_, i) => `TST-${String(i + 1)}`)
const grows = (weeks: number, added: number, done: number): NoPace => ({ more_comes_than_goes: { weeks, added: some_(added), done: some_(done) } })

test('when it is finished is said with two days, and with what they are worked out from', () => {
  expect(said({ weeks: 8, early: '2027-01-12', late: '2027-02-14' })).toBe('At the pace of the last 8 weeks, the project could finish between January 12 and February 14.')
  expect(said({ weeks: 3, early: '2027-01-12', late: '2027-01-12' })).toBe('At the pace of the last 3 weeks, the project could finish around January 12.')
  // Far away the year is said too, and then with both.
  expect(said({ weeks: 8, early: '2027-03-01', late: '2028-02-01' })).toBe('At the pace of the last 8 weeks, the project could finish between March 1, 2027 and February 1, 2028.')
  // One week or two can be chosen, and then nothing is said of the two slowest ones.
  expect(said({ weeks: 1, early: '2027-01-12', late: null })).toBe('At the pace of the last week, the project could finish on January 12 at the earliest. Some periods had no completed work, so there’s no latest estimate.')
  expect(said({ weeks: 2, early: '2027-01-12', late: '2027-01-20' })).toMatch(/^At the pace of the last 2 weeks,/)
})

test('too early to say: how many weeks it takes, how many there are, and when it can be read', () => {
  const young = (weeks: number, more: Partial<typeof usual> = {}) => said({ too_short: { weeks } }, more)
  expect(young(2)).toBe('It’s too early to estimate a finish date. Estimates need 3 full weeks of data. So far, 2 of 3. Check again on Monday.')
  expect(young(1, { first: '2026-12-08' })).toBe('It’s too early to estimate a finish date. Estimates need 3 full weeks of data. So far, 1 of 3. Check again on December 28.')
  expect(young(0, { first: today, needs: 1 })).toBe('It’s too early to estimate a finish date. Estimates need 1 full week of data. So far, 0 of 1. Check again on December 28.')
  expect(young(2, { today: '2026-12-20' })).toContain('Check again tomorrow')
})

test('only older weeks counted: there is nothing recent to go by, and nothing is said of work that grows', () => {
  expect(said(grows(0, 0, 0))).toBe('There aren’t any recent full weeks of work to base an estimate on.')
})

test('the day from which on it can be read goes by whole weeks from Monday to Sunday', () => {
  const on = (first: string, weeks: number, needs = 3, now = today) => readOn({ first, needs, today: now }, weeks)
  expect(on('2026-11-30', 2)).toBe('2026-12-21')
  // A week that was left out makes it a week later.
  expect(on('2026-11-30', 1)).toBe('2026-12-28')
  // On the first day of a new week that one has just begun.
  expect(on('2026-11-30', 2, 3, '2026-12-14')).toBe('2026-12-21')
  // Over a change of the clock and over New Year too.
  expect(on('2026-10-19', 1, 3, '2026-10-26')).toBe('2026-11-09')
  // The days before the first Sunday are no whole week. Rather a few days late than early.
  expect(on('2026-12-16', 0)).toBe('2027-01-11')
  expect(on('2026-11-30', 0, 3, '2026-12-05')).toBe('2026-12-28')
})

test('more comes than goes: the two numbers are counted, and one of a thing is one', () => {
  expect(said(grows(8, 24, 12))).toBe('Work is added faster than it’s completed. In the last 8 weeks, 24 issues were added and 12 were finished. At this rate, the work won’t finish.')
  expect(said(grows(1, 1, 0))).toBe('Work is added faster than it’s completed. In the last week, 1 issue was added and 0 were finished. At this rate, the work won’t finish.')
  expect(said(grows(3, 2, 1))).toContain('2 issues were added and 1 was finished')
  expect(said(grows(3, 5, 5))).toMatch(/^Work is added as fast as it’s completed\. /)
  expect(said(grows(3, 0, 0))).toBe('Nothing was added or finished in the last 3 weeks.')
  expect(said(grows(8, 1200, 1100))).toContain('1,200 issues were added and 1,100 were finished')
})

test('nothing left is something else than nothing in it', () => {
  expect(said('nothing_left')).toBe('All issues are done.')
  expect(said('nothing_left', { all: 0 })).toBe('No issues left.')
})

test('without a day to say, none is named as the end', () => {
  for (const none of ['nothing_left', { too_short: { weeks: 1 } }, grows(8, 24, 12)] satisfies NoPace[]) {
    const { before, strong } = whenFinished(none, usual)
    expect(before + strong).not.toMatch(/\d/)
  }
})
