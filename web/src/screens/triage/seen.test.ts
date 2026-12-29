import { expect, test } from 'vitest'
import { after } from './seen.ts'

test('a value is what it was changed to, and labels are what is left with what came', () => {
  expect(after(1, 2)).toBe(2)
  expect(after('bug', null)).toBeNull()
  expect(after([3, 4], { add: [1, 4], remove: [3] })).toEqual([4, 1])
  expect(after([], { add: ['owner'], remove: [] })).toEqual(['owner'])
})
