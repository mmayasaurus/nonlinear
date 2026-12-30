import { expect, test } from 'vitest'
import type { Changes } from './columns.ts'
import { readTyped } from './typed.ts'

const as = (kind: 'text' | 'number' | 'link', needed?: string): Changes => ({ as: kind, value: () => null, edits: () => [], ...(needed !== undefined && { needed }) })

test('a number is read as it stands in the cell, and nothing else is taken for one', () => {
  const read = (typed: string) => {
    const its = readTyped(typed, as('number'))
    return 'to' in its ? its.to : 'no'
  }
  expect(['12', '+12', ' 3.5 ', '12.', '-4', '.5', '-.5', '1,250.', '1,250.5', '-1,250,000', '1,250,000', '0', '0,125', ''].map(read))
    .toEqual([12, 12, 3.5, 12, -4, 0.5, -0.5, 1250, 1250.5, -1_250_000, 1_250_000, 0, 0.125, null])
  const wrong = ['abc', '12h', '1250,500', '1,25,000', '1.5,000', '1e5', '0x10', 'Infinity', '1 2', '.', '+', '-', '12..3']
  expect(wrong.map(read)).toEqual(wrong.map(() => 'no'))
})

test('a very long line of digits is read without slowing down', () => {
  const number = as('number')
  const began = performance.now()
  expect(readTyped(`${'1'.repeat(100_000)}a`, number)).toEqual({ wrong: 'Write a number, such as 4 or 2.5.' })
  expect(readTyped(`${'1'.repeat(50_000)}.${'1'.repeat(50_000)}a`, number)).toEqual({ wrong: 'Write a number, such as 4 or 2.5.' })
  expect(readTyped(`1${',000'.repeat(33_333)}a`, number)).toEqual({ wrong: 'Write a number, such as 4 or 2.5.' })
  expect(readTyped(`1${'.'.repeat(1)}${'0'.repeat(100_000)}`, number)).toEqual({ to: 1 })
  expect(readTyped(`1.${'0'.repeat(100_000)}1`, number)).toHaveProperty('wrong')
  expect(performance.now() - began).toBeLessThan(200)
})

test('an address gets its beginning, and only one of the internet is taken', () => {
  const read = (typed: string) => {
    const its = readTyped(typed, as('link'))
    return 'to' in its ? its.to : 'no'
  }
  expect(['example.com', 'http://a.example/x', ''].map(read)).toEqual(['https://example.com', 'http://a.example/x', null])
  expect(['javascript:alert(1)', 'ftp://a.example', 'two words', 'word'].map(read)).toEqual(['no', 'no', 'no', 'no'])
  // The dot belongs into the name of the place, with something behind it.
  expect(['http://a/b.c', 'http://a.', 'a.example/two words'].map(read)).toEqual(['no', 'no', 'no'])
})

test('a very long address is read without slowing down', () => {
  const link = as('link')
  const dots = `https://${'a.'.repeat(50_000)}`
  const began = performance.now()
  expect(readTyped(`${dots}com`, link)).toEqual({ to: `${dots}com` })
  expect(readTyped(`${dots}/ b`, link)).toHaveProperty('wrong')
  expect(performance.now() - began).toBeLessThan(200)
})

test('a text loses the space around it, and one that has to be there can’t be empty', () => {
  expect(readTyped('  A title ', as('text'))).toEqual({ to: 'A title' })
  expect(readTyped('   ', as('text'))).toEqual({ to: null })
  expect(readTyped('   ', as('text', 'It needs a word.'))).toEqual({ wrong: 'It needs a word.' })
})
