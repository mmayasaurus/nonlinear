import { expect, test } from 'vitest'
import { endOfPart } from './in-parts.ts'

const much = { characters: 1_000, milliseconds: 10 }

test('a part ends at the end of a line, if there is one near', () => {
  expect(endOfPart('short', 0, much)).toBe(5)
  expect(endOfPart('a'.repeat(3_000), 0, much)).toBe(1_000)
  expect(endOfPart(`${'a'.repeat(900)}\n${'b'.repeat(3_000)}`, 0, much)).toBe(901)
  // That would be too little.
  expect(endOfPart(`${'a'.repeat(100)}\n${'b'.repeat(3_000)}`, 0, much)).toBe(1_000)
  expect(endOfPart('a'.repeat(1_500), 1_000, much)).toBe(1_500)
})

test('a part is shorter where the browser takes long for each letter', () => {
  const both = 'אa'.repeat(500)
  expect(endOfPart(both, 0, much)).toBeLessThan(500)
  expect(endOfPart(both, 0, { ...much, milliseconds: 1_000 })).toBe(1_000)
  // But never so short that nothing is left of it.
  expect(endOfPart(both, 0, { ...much, milliseconds: 0 })).toBeGreaterThanOrEqual(50)
})

test('a part doesn\'t end in the middle of an emoji', () => {
  const text = `a${'🎉'.repeat(2_000)}`
  expect(endOfPart(text, 0, much)).toBe(1_001)
})
