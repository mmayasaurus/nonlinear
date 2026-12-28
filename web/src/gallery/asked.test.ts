import { expect, test } from 'vitest'
import { howMany } from './asked.ts'

test('the gallery makes at most 20,000 rows or drafts, and only for whole numbers', () => {
  for (const count of [null, '', '0', '-1', '2.5', 'Infinity', '1e999', 'many']) expect(howMany(count), String(count)).toBe(0)
  expect(howMany('42')).toBe(42)
  expect(howMany('20000')).toBe(20_000)
  expect(howMany('20001')).toBe(20_000)
})
