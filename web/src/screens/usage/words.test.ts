import { describe, expect, test } from 'vitest'
import type { Limit, PlanAccount, PlanAnswer } from '../usage-and-files.ts'
import { around, big, bigInWords, headline, hours, inBars, listed, percent, runsOut, sum, ticks, took } from './words.ts'

const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()
const now = at(26, 14, 46)
const limit = (more: Partial<Limit> = {}): Limit => ({ name: 'Week', used: 40, full_again: at(29, 19), runs_out: null, ...more })
const account = (name: string, answer: PlanAnswer): PlanAccount => ({
  id: name, name, program: name, agents: [], working: { agents: [], issues: [] }, credits: null, answer,
})
const has = (name: string, more: Partial<Limit> = {}) => account(name, { kind: 'limits', limits: [limit(more)] })

test('big numbers', () => {
  expect([0, 7, 999, 1_000, 951_400, 999_499, 999_500, 2_100_000, 9_949_999, 9_950_000, 38_000_000, 1_200_000_000].map(big)).toEqual(
    ['0', '7', '999', '1K', '951K', '999K', '1.0M', '2.1M', '9.9M', '10M', '38M', '1.2B'])
  expect([1_234, 16_580_000, 2_000_000, 1_500_000_000].map(bigInWords)).toEqual(['1,234', '16.6 million', '2 million', '1.5 billion'])
})

test('a percentage never says full or empty when it isn’t', () => {
  expect([0, 0.3, 1, 61.6, 99.2, 99.9, 100, 104].map(percent)).toEqual(['0%', 'Under 1%', '1%', '62%', '99%', '99%', '100%', '104%'])
})

test('how long, in two parts at most', () => {
  const minute = 60_000
  expect([10_000, 35 * minute, 60 * minute, 160 * minute, 1440 * minute, 27 * 60 * minute, 1439.7 * minute, 47.9 * 60 * minute].map(took)).toEqual(
    ['under 1 min', '35 min', '1 hr', '2 hr 40 min', '1 day', '1 day 3 hr', '1 day', '2 days'])
  expect([0, 10 * minute, 26.4 * 60 * minute].map(hours)).toEqual(['0 hr', 'under 1 hr', '26 hr'])
})

test('names in a row', () => {
  expect([[], ['a'], ['a', 'b'], ['a', 'b', 'c']].map(listed)).toEqual(['', 'a', 'a and b', 'a, b and c'])
})

describe('when it runs out', () => {
  test('to the hour, and never an hour that is over', () => {
    expect(around(at(26, 17, 10), now)).toMatch(/^today around 5\sPM$/)
    expect(around(at(26, 16, 40), now)).toMatch(/^today around 5\sPM$/)
    expect(around(at(27, 9), now)).toMatch(/^tomorrow around 9\sAM$/)
    expect(around(at(26, 15, 10), now)).toBe('within the hour')
  })
  test('only before it begins again, and only if that is still ahead', () => {
    expect(runsOut(limit({ runs_out: at(26, 17) }), now)).toBe(at(26, 17))
    expect(runsOut(limit({ runs_out: at(30, 9) }), now)).toBeUndefined()
    expect(runsOut(limit({ runs_out: at(26, 14) }), now)).toBeUndefined()
    expect(runsOut(limit({ runs_out: at(30, 9), full_again: null }), now)).toBe(at(30, 9))
    expect(runsOut(limit(), now)).toBeUndefined()
  })
})

describe('the sentence at the top', () => {
  const said = (...accounts: PlanAccount[]) => {
    const { look, first, rest } = headline(accounts, now)
    return `${look}: ${first} ${rest}`.trim().replace(/\s/g, ' ')
  }
  const silent: PlanAnswer = { kind: 'no_answer', at: now, last: null }
  const odd: PlanAnswer = { kind: 'odd', shows: null, last: null }
  test('what runs out comes first', () => {
    expect(said(has('A'), has('B', { runs_out: at(26, 17) }))).toBe('stuck: B runs out today around 5 PM. The others have room.')
    expect(said(has('B', { runs_out: at(26, 17) }))).toBe('stuck: B runs out today around 5 PM.')
    expect(said(account('A', silent), has('B', { runs_out: at(26, 17) }))).toBe('stuck: B runs out today around 5 PM. A didn’t answer.')
    expect(said(has('A'), has('B', { used: 100 }))).toBe('stuck: B is used up. The others have room.')
  })
  test('then what isn’t known, and what costs money', () => {
    expect(said(has('A'), account('B', silent), account('C', { kind: 'paid_key' }))).toBe('prog: B didn’t answer. C costs money right now.')
    expect(said(has('A'), account('B', odd))).toBe('prog: Of B nothing is known now. The others have room.')
    expect(said(...['A', 'B', 'C', 'D', 'E'].map((name) => account(name, silent)))).toBe(
      'prog: A didn’t answer. B didn’t answer. C didn’t answer. 2 more need a look.')
  })
  test('nobody says there is room when nobody knows', () => {
    expect(said(has('A'), has('B'))).toBe('done: Your plans have room.')
    expect(said(account('A', { kind: 'cannot_ask' }))).toBe('mut: Nobody can say how much is left.')
    expect(said(account('A', { kind: 'asking' }))).toBe('mut: Asking how much is left.')
    expect(said(account('A', silent), account('B', { kind: 'cannot_ask' }))).toBe('prog: A didn’t answer.')
  })
})

test('lines behind the bars are round, and the highest bar fits below the top', () => {
  expect(ticks(951_000).at).toEqual([0, 500_000, 1_000_000])
  for (const most of [1, 3, 7, 40, 951_000, 1_300_000, 88_000_000]) {
    const { at: lines, top } = ticks(most)
    expect(lines.length, String(most)).toBeGreaterThan(1)
    expect(lines.length, String(most)).toBeLessThan(5)
    expect(top).toBeGreaterThan(most)
    expect(lines.every(Number.isInteger), String(most)).toBe(true)
  }
  expect(ticks(0)).toEqual({ at: [0], top: 1 })
})

test('many days are put together by weeks, and none gets lost', () => {
  const days = (n: number) => Array.from({ length: n }, (_, i) => ({ day: String(i) }))
  expect(inBars(days(90))).toHaveLength(90)
  const weeks = inBars(days(366))
  expect(weeks).toHaveLength(53)
  expect(weeks.flat()).toHaveLength(366)
  expect(weeks.at(-1)).toHaveLength(7)
})

test('not known isn’t 0', () => {
  expect(sum([null, null])).toBeNull()
  expect(sum([null, 0])).toBe(0)
  expect(sum([1, null, 2])).toBe(3)
})
