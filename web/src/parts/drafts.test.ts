import { expect, test, vi } from 'vitest'
import { draftAfter, textOf, typing, type Draft, type Writing } from './drafts.ts'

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

function written(drafts: Record<string, Draft> = {}) {
  const write = vi.fn<Writing['write']>()
  return { writing: { drafts, write }, write }
}

test('a draft keeps the text that it began with, whatever stands there by now', () => {
  const fresh = written()
  typing(fresh.writing, 'title', 'A title')('A title!')
  expect(fresh.write).toHaveBeenLastCalledWith('title', { from: 'A title', text: 'A title!' })

  // An agent has changed the title since. The draft still says what the owner saw.
  const begun = written({ title: { from: 'A title', text: 'A title!' } })
  typing(begun.writing, 'title', 'Another title')('A title!!')
  expect(begun.write).toHaveBeenLastCalledWith('title', { from: 'A title', text: 'A title!!' })
})

test('a text that is as it was is no draft', () => {
  const begun = written({ title: { from: 'A title', text: 'A title!' } })
  typing(begun.writing, 'title', 'Another title')('A title')
  expect(begun.write).toHaveBeenLastCalledWith('title', null)
  const fresh = written()
  typing(fresh.writing, 'comment')('')
  expect(fresh.write).toHaveBeenLastCalledWith('comment', null)
})

test('a field shows the draft, or what stands there', () => {
  expect(textOf({ drafts: { title: { from: 'A', text: 'B' } } }, 'title', 'A')).toBe('B')
  expect(textOf({ drafts: { title: { from: 'A', text: '' } } }, 'title', 'A')).toBe('')
  expect(textOf({ drafts: {} }, 'title', 'A')).toBe('A')
  expect(textOf({ drafts: {} }, 'comment')).toBe('')
})
