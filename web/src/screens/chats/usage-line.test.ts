import { expect, test } from 'vitest'
import type { Allowance } from '../../wire/Allowance.ts'
import type { KeyRow } from '../../wire/KeyRow.ts'
import type { TellAt } from '../../wire/TellAt.ts'
import { sampleKeyRows } from '../../gallery/keys-samples.ts'
import { keyWindows, planWindows, warning } from './usage-line.tsx'

function window(name: string, used: number, starts_anew: number): Allowance {
  return { name, models: 'all', left: { percent: 100 - used }, starts_anew, window: 300, holds: 'together', costs_money: false, runs_out: null }
}

test('a chat names the earliest low window but waits for the last empty one', () => {
  const low = (a: number, b: number, now = 1, hidden = '') => {
    const allowances = [window('Week', a, 500), window('5 hours', b, 100), window('Already reset', 100, 1)]
    return warning(planWindows({ at: 1, allowances }, '', now), now, 90, null, hidden)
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

test('what the owner chose in the notices decides in the chat too, and short limits count from the start', () => {
  const line = (used: number, name: string, rules: TellAt[] | null, hidden = '', nearly: number | null = 90) => {
    const allowances = [{ ...window(name, used, 500), window: name === '5 hours' ? 300 : 10080 }]
    return warning(planWindows({ at: 1, allowances }, '', 1), 1, nearly, rules, hidden)
  }
  const at = (percent: number, allowance: string | null = 'day+'): TellAt => ({ used: { percent, allowance } })
  expect(line(96, 'Week', [])).toBeUndefined()
  expect(line(96, '5 hours', [])).toBeUndefined()
  expect(line(96, 'Week', [at(97)])).toBeUndefined()
  expect(line(96, 'Week', null, '', null)).toBeUndefined()
  expect(line(90, '5 hours', [at(97)])).toBeDefined()
  expect(line(90, '5 hours', [at(97, null)])).toBeUndefined()
  const first = line(72, 'Week', [at(70), at(80)])
  expect(line(79, 'Week', [at(70), at(80)], first?.mark)).toBeUndefined()
  expect(line(80, 'Week', [at(70), at(80)], first?.mark)).toBeDefined()

  const spends = (micros: number, month: KeyRow['settings']['limits']['month'], rules: TellAt[] | null) => {
    const row = sampleKeyRows[0]
    if (!row) throw new Error('The sample key is missing.')
    const { settings } = row
    const key: KeyRow = { ...row, state: 'saved', spent: micros, unknown: 0, month_ends: 500, settings: { ...settings, limits: { ...settings.limits, day: 'no', month } } }
    return warning(keyWindows(key, 1, rules), 1, 90, rules, '', true)
  }
  const spent: TellAt = { spent: { amount: { currency: 'USD', micros: 20_000_000 } } }
  expect(spends(20_000_000, 'no', [spent])).toBeDefined()
  expect(spends(20_000_000, { cents: 10_000 }, [spent])).toBeDefined()
  expect(spends(19_000_000, { cents: 10_000 }, [spent])).toBeUndefined()
  expect(spends(80_000_000, { cents: 10_000 }, null)).toBeDefined()
  expect(spends(99_000_000, { cents: 10_000 }, [])).toBeUndefined()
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
