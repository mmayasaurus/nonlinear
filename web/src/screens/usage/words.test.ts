import { describe, expect, test } from 'vitest'
import type { Limit, PlanAccount, PlanAnswer } from '../usage-and-files.ts'
import { around, big, bigInWords, headline, hours, inBars, isKnown, percent, runsOut, sum, ticks, took } from './words.ts'

const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()
const now = at(26, 14, 46)
const limit = (more: Partial<Limit> = {}): Limit => ({ name: 'Week', used: 40, full_again: at(29, 19), runs_out: null, stops_all: null, ...more })
const account = (name: string, answer: PlanAnswer): PlanAccount => ({
  id: name, name, program: name, agents: [], working: { agents: [], issues: [] }, credits: null, ask_again_at: null, answer,
})
const have = (name: string, ...limits: Limit[]) => account(name, { kind: 'limits', at: now, limits })
const has = (name: string, more: Partial<Limit> = {}) => have(name, limit(more))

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
  const odd: PlanAnswer = { kind: 'odd', at: now, shows: null, last: null }
  const soon = { runs_out: at(26, 17) }
  test('what runs out comes first, and it says which limit', () => {
    expect(said(has('A'), has('B', soon))).toBe('stuck: B: “Week” runs out today around 5 PM. The others have room.')
    expect(said(has('B', soon))).toBe('stuck: B: “Week” runs out today around 5 PM.')
    expect(said(account('A', silent), has('B', soon))).toBe('stuck: B: “Week” runs out today around 5 PM. A didn’t answer.')
    expect(said(has('A'), has('B', { used: 100 }))).toBe('stuck: B: “Week” is used up. The others have room.')
    // Two of them: the one that is over first is named.
    expect(said(have('B', limit({ name: 'Week', runs_out: at(27, 9) }), limit({ name: '5 hours', runs_out: at(26, 17) })))).toBe(
      'stuck: B: “5 hours” runs out today around 5 PM.')
  })
  test('a plan is called used up only if the server says that the limit counts for everything', () => {
    // Only one model is used up. Agents on another one go on.
    const opus = have('Claude', limit({ name: 'This week, all models', used: 62 }), limit({ name: 'This week, Opus', used: 100 }), limit({ name: '5 hours', used: 10 }))
    expect(said(opus)).toBe('stuck: Claude: “This week, Opus” is used up.')
    expect(said(has('B', { used: 100, stops_all: false }))).toBe('stuck: B: “Week” is used up.')
    expect(said(has('B', { used: 100, stops_all: true }))).toBe('stuck: B is used up.')
    expect(said(has('B', { ...soon, stops_all: true }))).toBe('stuck: B runs out today around 5 PM.')
    expect(said(have('B', limit({ name: 'Opus', used: 100 }), limit({ name: 'Sonnet', used: 104 })))).toBe('stuck: B: “Opus” and “Sonnet” are used up.')
    // It has begun again since, so nobody knows that it is used up.
    expect(said(has('B', { used: 100, full_again: at(26, 14) }))).toBe('prog: Of B nothing is known now.')
  })
  test('room only where a limit is known now, and none is nearly full', () => {
    // No pace is known yet, and it is all but full.
    expect(said(has('A', { used: 99.6 }))).toBe('prog: A: “Week” is 99% used.')
    expect(said(has('A', { used: 90 }))).toBe('prog: A: “Week” is 90% used.')
    // By the number that is shown: nobody reads "90% used" beside "Your plan has room."
    expect(said(has('A', { used: 89.5 }))).toBe('prog: A: “Week” is 90% used.')
    expect(said(has('A', { used: 89.4 }))).toBe('done: Your plan has room.')
    // Its only limit has begun again: the line says "Not known", and so does this.
    expect(said(has('A', { full_again: at(26, 14) }))).toBe('prog: Of A nothing is known now.')
    expect(said(has('A', { used: 99.6 }), has('B'))).toBe('prog: A: “Week” is 99% used. The others have room.')
    expect(said(has('A', { used: 100 }), has('B', { used: 95 }))).toBe('stuck: A: “Week” is used up. B: “Week” is 95% used.')
    expect(said(has('A', { used: 100 }), has('B', { full_again: at(26, 14) }))).toBe('stuck: A: “Week” is used up. Of B nothing is known now.')
    // One of two limits is known: the page says what it knows.
    expect(said(have('A', limit({ name: 'Week' }), limit({ name: '5 hours', full_again: at(26, 14) })))).toBe('done: Your plan has room.')
    // The program says that there is no limit at all.
    expect(said(have('A'))).toBe('done: Your plan has room.')
  })
  test('a number that is none is "not known", never room', () => {
    for (const used of [NaN, -3, null as unknown as number, Infinity]) {
      expect(said(has('A', { used })), String(used)).toBe('prog: Of A nothing is known now.')
      expect(isKnown(limit({ used }), now)).toBe(false)
    }
    expect(percent(NaN)).toBe('Not known')
    expect(percent(-3)).toBe('Not known')
  })
  test('an answer that used a model', () => {
    expect(said(has('A'), account('B', { kind: 'used_model', at: now, shows: '/usage', last: null }))).toBe('prog: Nonlinear has stopped asking B. The others have room.')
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
