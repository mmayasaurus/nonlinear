import { expect, test } from 'vitest'
import { hasWords, plain } from './plain.ts'

test('letters are compared without their size, their accents and the bend of an apostrophe', () => {
  expect(plain('Über die Höhe')).toBe('uber die hohe')
  // An accent that is a sign of its own, and two letters written as one.
  expect(plain('I\u0301talo writes ﬁles')).toBe('italo writes files')
  expect(plain('Two agents can\u2019t')).toBe(plain('Two agents can\'t'))
  expect(plain('100% (sure?).*')).toBe('100% (sure?).*')
})

test('typed words find a text whatever the accents and the order', () => {
  expect(hasWords('Café on the corner', 'corner cafe')).toBe(true)
  expect(hasWords('Cafe', 'café')).toBe(true)
  expect(hasWords('Cafe', 'tea')).toBe(false)
  expect(hasWords('Cafe on the corner', 'cafe tea')).toBe(false)
  // The keyboard types the straight apostrophe, and the line has the curly one.
  expect(hasWords('End agent-a’s claim', 'agent-a\'s')).toBe(true)
  expect(hasWords('Cafe', '')).toBe(true)
})
