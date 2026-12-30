import { expect, test } from 'vitest'
import { notesIn, type Note } from './notes.ts'

function box() {
  const all = new Map<string, string>()
  return { getItem: (key: string) => all.get(key) ?? null, setItem: (key: string, text: string) => void all.set(key, text), removeItem: (key: string) => void all.delete(key), all }
}
const note = (request: string): Note => ({ request, op: { owner: { add_team: { prefix: 'GAR', name: 'Garden' } } }, texts: { name: 'Garden' } })

test('a note is there until it is dropped, also for a page that was loaded anew', () => {
  const its = box()
  notesIn(its, 'projects').put('TST', note('one'))
  expect(notesIn(its, 'projects').all()).toEqual({ TST: note('one') })
  notesIn(its, 'projects').drop('TST')
  expect(notesIn(its, 'projects').all()).toEqual({})
  expect(its.all.size).toBe(0)
})

test('New issue and a new project never read the notes of each other', () => {
  const its = box()
  notesIn(its).put('a', note('one'))
  notesIn(its, 'projects').put('TST', note('two'))
  expect(notesIn(its).all()).toEqual({ a: note('one') })
  expect(notesIn(its, 'projects').all()).toEqual({ TST: note('two') })
})

test('without a place to keep them nothing is remembered, and nothing breaks', () => {
  const none = notesIn(undefined, 'projects')
  none.put('TST', note('one'))
  expect(none.all()).toEqual({})
  const full = notesIn({ getItem: () => '{', setItem: () => { throw new Error('It is full.') }, removeItem: () => undefined })
  full.put('TST', note('one'))
  expect(full.all()).toEqual({})
})
