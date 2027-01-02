import { expect, test, vi } from 'vitest'
import { completed, putAwaySent } from './review-drafts.ts'

test('a partial review puts away only confirmed drafts that still match the ones sent', () => {
  const drafts = {
    'reply one': { text: 'First reply', from: 'a' },
    'reply two': { text: 'Second reply', from: 'b' },
    'resolve one': { text: 'Mark as resolved', from: 'c' },
    'resolve two': { text: 'Mark as resolved', from: 'd' },
    review: { text: 'Summary', from: 'e' },
  }
  const writing = { drafts, putAway: vi.fn(), write: vi.fn(), throwAway: vi.fn() }
  const current = { ...drafts, 'reply two': { text: 'Changed', from: 'b' }, 'resolve two': { ...drafts['resolve two'], from: 'new' } }
  const included = Object.entries(drafts).map(([name, draft]) => ({ name, text: draft.text }))
  putAwaySent(writing, current, included, completed(null))
  expect(writing.putAway).not.toHaveBeenCalled()
  putAwaySent(writing, current, included, completed({ completed: [
    { kind: 'reply', thread: 'one' }, { kind: 'reply', thread: 'two' }, { kind: 'resolved', thread: 'one' }, { kind: 'resolved', thread: 'two' },
  ] }))
  expect(writing.putAway.mock.calls).toEqual([['reply one', 'First reply'], ['resolve one', 'Mark as resolved']])
  putAwaySent(writing, current, included, completed({ completed: [{ kind: 'comment' }] }))
  expect(writing.putAway).toHaveBeenLastCalledWith('review', 'Summary')
})
