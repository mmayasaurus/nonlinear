import { expect, test } from 'vitest'
import type { Allowance } from '../../wire/Allowance.ts'
import { planWindows, warning } from './usage-line.tsx'

function window(name: string, used: number, starts_anew: number): Allowance {
  return { name, models: 'all', left: { percent: 100 - used }, starts_anew, window: 300, holds: 'together', costs_money: false, runs_out: null }
}

test('a chat names the earliest low window but waits for the last empty one', () => {
  const low = (a: number, b: number, now = 1, hidden = '') => {
    const allowances = [window('Week', a, 500), window('5 hours', b, 100), window('Already reset', 100, 1)]
    return warning(planWindows({ at: 1, allowances }, '', now), now, 90, [], hidden)
  }
  const first = low(96, 90)
  expect(first?.one.name).toBe('5 hours')
  expect(low(96, 94, 1, first?.mark)).toBeUndefined()
  expect(low(96, 95, 1, first?.mark)?.one.name).toBe('5 hours')
  // × is for all that is low now. Going down a little and up again is no news, another number is.
  expect(low(97, 89, 1, low(96, 90)?.mark)).toBeUndefined()
  expect(low(89, 92, 1, low(96, 90)?.mark)).toBeUndefined()
  expect(low(95, 90, 1, low(94, 90)?.mark)?.one.name).toBe('Week')
  expect(low(100, 100)?.one.name).toBe('Week')
  expect(low(100, 99)?.one.name).toBe('Week')
  expect(low(99, 100)?.one.name).toBe('5 hours')
  expect(low(100, 100, 501)).toBeUndefined()
})

test('a balance is shown only in the unit reported and never guessed from missing usage', () => {
  const balance = (left: Allowance['left']) => {
    const windows = planWindows({ at: 1, allowances: [{ ...window('Balance', 0, 50), left }] }, '', 1)
    return warning(windows, 1, 90, [{ left: { amount: { micros: 5000000, currency: 'USD' } } }], '')
  }
  expect(balance({ credits: 100 })).toBeUndefined()
  expect(balance({ not_known: 'not_told' })).toBeUndefined()
  expect(balance({ money: { left: 4000000, of: null } })?.empty).toBe(false)
  expect(balance({ money: { left: 0, of: null } })?.empty).toBe(true)
})
