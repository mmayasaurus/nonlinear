import { expect, test } from 'vitest'
import { draftAfter, textOf } from './drafts.ts'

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

test('a field shows the draft, or what stands there', () => {
  expect(textOf({ drafts: { title: { from: 'A', text: 'B' } } }, 'title', 'A')).toBe('B')
  expect(textOf({ drafts: { title: { from: 'A', text: '' } } }, 'title', 'A')).toBe('')
  expect(textOf({ drafts: {} }, 'title', 'A')).toBe('A')
  expect(textOf({ drafts: {} }, 'comment')).toBe('')
})
