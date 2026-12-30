import { expect, test } from 'vitest'
import { sample } from './sample.ts'

test('the same issue can be in both lists, and the last issue can be picked first', () => {
  const ids = Array.from({ length: 5000 }, (_, i) => `TST-${String(i + 1)}`)
  const picked = sample([...ids, ...ids], () => 0.99999)
  expect(picked[0]).toBe('TST-5000')
  expect(picked).toHaveLength(20)
  expect(new Set(picked).size).toBe(20)
  expect(sample(['TST-1', 'TST-1'])).toEqual(['TST-1'])
})
