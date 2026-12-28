import { expect, test } from 'vitest'
import { few, listed } from './listed.ts'

test('words in a row', () => {
  const rows = [[], ['a'], ['a', 'b'], ['a', 'b', 'c']]
  expect(rows.map((words) => listed(words))).toEqual(['', 'a', 'a and b', 'a, b and c'])
  expect(rows.map((words) => listed(words, 'or'))).toEqual(['', 'a', 'a or b', 'a, b or c'])
})

test('of many only three are said, and how many more there are', () => {
  const ids = (count: number) => Array.from({ length: count }, (_, i) => `TST-${String(i + 1)}`)
  expect(few(ids(0))).toBe('')
  expect(few(ids(3))).toBe('TST-1, TST-2 and TST-3')
  expect(few(ids(4))).toBe('TST-1, TST-2, TST-3 and 1 more')
  expect(few(ids(80))).toBe('TST-1, TST-2, TST-3 and 77 more')
})
