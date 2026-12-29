import { expect, test } from 'vitest'
import { moveOn, placeOf, staysHere } from './places.ts'

test('Back and Forward return to the place of each visit to the same path', () => {
  const list = { path: '/team/TST/issues', choices: '', entry: 'list' }
  const board = { ...list, choices: '?view=board', entry: 'board' }
  expect(staysHere(board, list, 'back')).toBe(false)
  expect(staysHere(list, board, 'back')).toBe(false)
  // Closing a screen over the list leaves the very same entry underneath.
  expect(staysHere(list, list, 'back')).toBe(true)
  expect(staysHere(list, board, 'instead')).toBe(true)
  expect(staysHere(list, board, 'new')).toBe(true)
})

test('an entry of the history keeps what it was told, and another one has its own', () => {
  placeOf('a').scrolled.set('list', { top: 300, left: 0, rest: 40 })
  placeOf('a').own.set('folded', ['Done'])
  expect(placeOf('a').scrolled.get('list')).toEqual({ top: 300, left: 0, rest: 40 })
  expect(placeOf('b').scrolled.size).toBe(0)
  expect(placeOf('a').own.get('folded')).toEqual(['Done'])
})

test('what an entry kept goes along when it gets another name', () => {
  placeOf('c').focus = { place: 'list', key: 'TST-14' }
  moveOn('c', 'd')
  expect(placeOf('d').focus).toEqual({ place: 'list', key: 'TST-14' })
  expect(placeOf('c').focus).toBeUndefined()
  // An entry that kept nothing takes nothing away from the next one.
  placeOf('e').focus = { place: undefined, key: 'x' }
  moveOn('never-there', 'e')
  expect(placeOf('e').focus).toEqual({ place: undefined, key: 'x' })
})

test('only the newest entries are remembered', () => {
  placeOf('first').own.set('mark', true)
  for (let at = 0; at < 250; at++) placeOf(`more-${String(at)}`)
  expect(placeOf('first').own.size).toBe(0)
  placeOf('more-249').own.set('mark', true)
  expect(placeOf('more-249').own.get('mark')).toBe(true)
})
