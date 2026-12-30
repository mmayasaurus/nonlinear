import { expect, test } from 'vitest'
import { isSame, linkWords, moved, read, wordsOf } from './field-values.ts'
import type { FieldKind, OwnField } from './made-of.ts'

const field = (kind: FieldKind, id = 1): OwnField => ({
  id, team: null, name: 'Size', kind, agents_may_set: true, position: id,
  choices: [{ id: 5, name: 'Large', color: 'done', position: 1 }, { id: 6, name: 'Small', color: null, position: 2 }],
})

test('what somebody types is read by the kind of the field', () => {
  expect(read('text', '  Two words ')).toEqual({ value: 'Two words' })
  expect(read('number', ' 4 ')).toEqual({ value: 4 })
  expect(read('number', '-2.5')).toEqual({ value: -2.5 })
  expect(read('number', '1,5')).toEqual({ value: 1.5 })
  expect(read('number', '1,000,000')).toEqual({ value: 1_000_000 })
  expect(read('link', 'https://example.com/a')).toEqual({ value: 'https://example.com/a' })
})

test('nothing typed is an empty field, and never 0', () => {
  for (const kind of ['text', 'number', 'link'] as const) expect(read(kind, '  ')).toEqual({ value: null })
})

test('what doesn’t fit says what does', () => {
  expect(read('number', 'many')).toEqual({ wrong: 'Write a number, such as 4 or 2.5.' })
  expect(read('number', '1e999')).toEqual({ wrong: 'Write a number, such as 4 or 2.5.' })
  expect(read('link', 'example')).toEqual({ wrong: 'Write a whole address. It begins with https://' })
  expect(read('link', 'javascript:alert(1)')).toEqual({ wrong: 'Write a whole address. It begins with https://' })
})

test('a value in words, also one whose choice is gone', () => {
  expect(wordsOf(field('one_of'), 5)).toBe('Large')
  expect(wordsOf(field('one_of'), 9)).toBe('Something that is gone')
  expect(wordsOf(field('some_of'), [5, 6])).toBe('Large and Small')
  expect(wordsOf(field('yes_no'), true)).toBe('Yes')
  expect(wordsOf(field('number'), 0)).toBe('0')
  expect(wordsOf(field('number'), 12_500)).toBe('12,500')
})

test('two values are the same if they say the same', () => {
  expect(isSame([6, 5], [5, 6])).toBe(true)
  expect(isSame([5], [5, 6])).toBe(false)
  expect(isSame(null, 0)).toBe(false)
  expect(isSame(null, null)).toBe(true)
})

test('an address shows without what every address has', () => {
  expect(linkWords('https://example.com/docs/')).toBe('example.com/docs')
  expect(linkWords('no address')).toBe('no address')
})

test('a field goes before another one, or to the end', () => {
  const all = [field('text', 1), field('text', 2), field('text', 3)]
  expect(moved(all, 3, 1).map(({ id }) => id)).toEqual([3, 1, 2])
  expect(moved(all, 1, null).map(({ id }) => id)).toEqual([2, 3, 1])
  expect(moved(all, 2, 2)).toBe(all)
  expect(moved(all, 1, 2)).toBe(all)
  // The other one has gone meanwhile.
  expect(moved(all, 1, 9).map(({ id }) => id)).toEqual([2, 3, 1])
})
