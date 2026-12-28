import { expect, test } from 'vitest'
import { madeUp } from '../../gallery/made-up.ts'
import { marksIn, search } from './search.ts'

const [like] = madeUp
if (!like) throw new Error('Nothing is made up.')
const row = (id: string, title: string) => ({ ...like, id, title })
const rows = [
  row('TST-1', 'Bring issues over from Linear'), row('TST-14', 'Über die Höhe: 100% (sure?)'), row('NON-14', 'Nothing linear here.*'),
  row('TST-2', 'I\u0301talo writes ﬁles'),
]
const found = (typed: string) => search(rows, typed).map(({ id }) => id)

test('the title and the key are searched, whatever the letters look like', () => {
  expect(found('linear')).toEqual(['TST-1', 'NON-14'])
  expect(found('LINEAR')).toEqual(['TST-1', 'NON-14'])
  expect(found('uber')).toEqual(['TST-14'])
  expect(found('HÖHE')).toEqual(['TST-14'])
  expect(found('hohe')).toEqual(['TST-14'])
  // Its accent is a sign of its own, and so it is in what is typed.
  expect(found('ítalo')).toEqual(['TST-2'])
  expect(found('tst-14')).toEqual(['TST-14'])
  expect(found('14')).toEqual(['TST-14', 'NON-14'])
})

test('each word has to be there, in any order', () => {
  expect(found('linear bring')).toEqual(['TST-1'])
  expect(found('tst linear')).toEqual(['TST-1'])
  expect(found('linear nowhere')).toEqual([])
})

test('nothing in it is a pattern', () => {
  expect(found('.*')).toEqual(['NON-14'])
  expect(found('100% (sure?)')).toEqual(['TST-14'])
  expect(found('[')).toEqual([])
  expect(found('\\')).toEqual([])
})

test('nothing typed finds everything, and gives the same list', () => {
  expect(search(rows, '')).toBe(rows)
  expect(search(rows, '  ')).toBe(rows)
})

test('what is marked is what stands there, with its accents', () => {
  expect(marksIn('Über die Höhe', 'uber hohe').split(' ')).toEqual(['uber', 'hohe', 'Über', 'Höhe'])
  expect(marksIn('I\u0301talo', 'ital').split(' ')).toEqual(['ital', 'I\u0301tal'])
  expect(marksIn('Bring issues over', 'Over')).toBe('over')
  expect(marksIn('Bring issues over', ' ')).toBe('')
})

test('an apostrophe is the same whether the keyboard typed it or a text has the curly one', () => {
  const both = [row('TST-3', 'Two agents can\u2019t claim one issue'), row('TST-4', 'It can\'t be opened'), row('TST-5', 'Cant of a roof')]
  const ids = (typed: string) => search(both, typed).map(({ id }) => id)
  expect(ids('can\'t')).toEqual(['TST-3', 'TST-4'])
  expect(ids('can\u2019t')).toEqual(['TST-3', 'TST-4'])
  expect(ids('cant')).toEqual(['TST-5'])
  // What is marked is what stands there.
  expect(marksIn('Two agents can\u2019t claim', 'can\'t').split(' ')).toEqual(['can\'t', 'can\u2019t'])
})

test('marks follow the original letters before, inside and after a match', () => {
  expect(marksIn('😀Über', 'uber')).toBe('uber Über')
  for (const [sign, folded] of [['😀', '😀'], ['🇦🇹', '🇦🇹'], ['ﬁ', 'fi'], ['ﬃ', 'ffi'], ['I\u0307', 'i'], ['𝕒', 'a']] as const) {
    expect(marksIn(`${sign}Über!`, 'uber'), sign).toBe('uber Über')
    expect(marksIn(`Über${sign}`, 'uber'), sign).toBe('uber Über')
    expect(marksIn(`Ü${sign}ber!`, `u${folded}ber`), sign).toBe(`u${folded}ber Ü${sign}ber`)
  }
  expect(marksIn('🇦🇹ﬁle😀ﬁle!', 'file')).toBe('file ﬁle')
})
