import { expect, test } from 'vitest'
import { byName, MOST } from './emoji.ts'

const one = (emoji: string, name: string, ...words: string[]) => ({ emoji, name, words })
const all = [one('🐑', 'Ewe', 'sheep', 'wool'), one('🐏', 'Ram', 'sheep'), one('👍', 'Thumbs up', 'yes', 'good'), one('🎉', 'Party popper', 'hooray')]
const names = (typed: string) => byName(all, typed).map(({ name }) => name)

test('an emoji is found by its name and by other words for it', () => {
  expect(names('sheep')).toEqual(['Ewe', 'Ram'])
  expect(names('party')).toEqual(['Party popper'])
  expect(names('up thumbs')).toEqual(['Thumbs up'])
})

test('a word only has to be begun, and capitals and spaces don’t matter', () => {
  expect(names('  SHE ')).toEqual(['Ewe', 'Ram'])
  expect(names('heep')).toEqual([])
})

test('the one that is called so comes before those that are only like it', () => {
  expect(byName([one('🐏', 'Male', 'ram'), one('🐑', 'Ram')], 'ram').map(({ emoji }) => emoji)).toEqual(['🐑', '🐏'])
})

test('nothing typed finds nothing, and a letter that fits hundreds shows the first of them', () => {
  expect(names('')).toEqual([])
  expect(names('   ')).toEqual([])
  expect(byName(Array.from({ length: 500 }, (_, i) => one(String(i), `A ${String(i)}`)), 'a')).toHaveLength(MOST)
})

test('a hyphen counts as a space, in what is typed too', () => {
  expect(names('thumbs-up')).toEqual(['Thumbs up'])
  expect(names('-')).toEqual([])
})
