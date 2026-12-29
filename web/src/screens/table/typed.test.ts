import { expect, test } from 'vitest'
import type { Changes } from './columns.ts'
import { readTyped } from './typed.ts'

const as = (kind: 'text' | 'number' | 'link', needed?: string): Changes => ({ as: kind, value: () => null, edits: () => [], ...(needed !== undefined && { needed }) })

test('a number is read as it stands in the cell, and nothing else is taken for one', () => {
  const read = (typed: string) => {
    const its = readTyped(typed, as('number'))
    return 'to' in its ? its.to : 'no'
  }
  expect(['12', ' 3.5 ', '-4', '.5', '1,250.5', '1,250,000', '0', ''].map(read)).toEqual([12, 3.5, -4, 0.5, 1250.5, 1_250_000, 0, null])
  // Many write 0.125 as "0,125". That is never 125.
  const wrong = ['abc', '12h', '1,2', '0,125', '-0,125', '1250,500', '1,25,000', '1.5,000', '1e5', '0x10', 'Infinity', '1 2']
  expect(wrong.map(read)).toEqual(wrong.map(() => 'no'))
})

test('an address gets its beginning, and only one of the internet is taken', () => {
  const read = (typed: string) => {
    const its = readTyped(typed, as('link'))
    return 'to' in its ? its.to : 'no'
  }
  expect(['example.com', 'http://a.example/x', ''].map(read)).toEqual(['https://example.com', 'http://a.example/x', null])
  expect(['javascript:alert(1)', 'ftp://a.example', 'two words', 'word'].map(read)).toEqual(['no', 'no', 'no', 'no'])
})

test('a text loses the space around it, and one that has to be there can’t be empty', () => {
  expect(readTyped('  A title ', as('text'))).toEqual({ to: 'A title' })
  expect(readTyped('   ', as('text'))).toEqual({ to: null })
  expect(readTyped('   ', as('text', 'It needs a word.'))).toEqual({ wrong: 'It needs a word.' })
})
