import { expect, test } from 'vitest'
import { draftAfter, leftOf, restAfter, textOf } from './drafts.ts'

test('a draft goes when the server has just what it says', () => {
  expect(draftAfter({ from: '', text: 'first' }, 'first')).toBeNull()
  expect(draftAfter({ from: 'A title', text: 'A title, longer' }, 'A title, longer')).toBeNull()
  // Somebody threw it away meanwhile.
  expect(draftAfter(undefined, 'first')).toBeNull()
})

test('what was written on while it was on its way stays, and goes on from what was sent', () => {
  expect(draftAfter({ from: '', text: 'first, and more' }, 'first')).toEqual({ from: 'first', text: 'first, and more' })
  expect(draftAfter({ from: 'A title', text: 'A title one two' }, 'A title one')).toEqual({ from: 'A title one', text: 'A title one two' })
  // Also if it is shorter now, or empty: that is a change like any other.
  expect(draftAfter({ from: 'A title', text: '' }, 'A title one')).toEqual({ from: 'A title one', text: '' })
  // A space more is a letter more. Nothing is cut off here.
  expect(draftAfter({ from: '', text: 'first ' }, 'first')).toEqual({ from: 'first', text: 'first ' })
})

test('of something new, only the words that were sent go out of the field', () => {
  expect(restAfter({ from: '', text: 'first' }, 'first')).toBeNull()
  expect(restAfter(undefined, 'first')).toBeNull()
  expect(restAfter({ from: '', text: 'first, and more' }, 'first')).toEqual({ from: '', text: ', and more' })
  // What kept the two apart isn't needed any more. A space at the beginning of a line stays.
  expect(restAfter({ from: '', text: 'first\n \n  second\n\nthird' }, 'first')).toEqual({ from: '', text: '  second\n\nthird' })
  // A line that is still empty is nothing that somebody wrote.
  expect(restAfter({ from: '', text: 'first \n' }, 'first')).toBeNull()
  // Whoever changed the beginning keeps all of it.
  const changed = { from: '', text: 'The first, and more' }
  expect(restAfter(changed, 'first')).toBe(changed)
})

test('only a comment is a thing of its own once it is sent', () => {
  const now = { from: 'Old', text: 'Mine, and more' }
  expect(leftOf('comment', now, 'Mine')).toEqual({ from: '', text: ', and more' })
  expect(leftOf('2', now, 'Mine')).toEqual({ from: 'Mine', text: 'Mine, and more' })
  expect(leftOf('Title', now, 'Mine, and more')).toBeNull()
})

test('a field shows the draft, or what stands there', () => {
  expect(textOf({ drafts: { title: { from: 'A', text: 'B' } } }, 'title', 'A')).toBe('B')
  expect(textOf({ drafts: { title: { from: 'A', text: '' } } }, 'title', 'A')).toBe('')
  expect(textOf({ drafts: {} }, 'title', 'A')).toBe('A')
  expect(textOf({ drafts: {} }, 'comment')).toBe('')
})
