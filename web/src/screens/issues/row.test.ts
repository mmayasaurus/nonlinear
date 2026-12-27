import { expect, test } from 'vitest'
import { madeUp } from '../../gallery/made-up.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { cardLook } from './row.tsx'
import type { Show } from './view.ts'

const usual: readonly Show[] = ['number', 'priority', 'who']

test('a card looks different by what can make it higher, and only if the view shows that', () => {
  const card = madeUp.find(({ id }) => id === 'TST-14')
  if (!card) throw new Error('Nothing made up is called TST-14.')
  const look = (more: Partial<IssueRow> = {}, show = usual, showsProject = false) => cardLook({ ...card, ...more }, show, showsProject)
  // A longer title, a flag more, nobody who has it.
  expect(look({ title: 'Two agents can’t claim the same issue, and neither can three' })).not.toBe(look())
  expect(look({ flags: ['stuck'] })).not.toBe(look())
  expect(look({ claim: null })).not.toBe(look())
  expect(look({ outside: true })).not.toBe(look())
  // Signs of life and times, and what stands in a place of its own.
  const heard = card.claim && { ...card.claim, since: 2, last_heard: 1, running_quiet: true }
  expect(look({ claim: heard, updated_at: 3, order: 9, priority: 4, status: 5 })).toBe(look())
  // What the view doesn't show takes no room.
  const more = { comments: 9, files: 4, labels: [], due_on: '2027-01-01', done_means: [3, 3] } satisfies Partial<IssueRow>
  expect(look(more)).toBe(look())
  const each: [Show, Partial<IssueRow>][] = [['comments', { comments: 9 }], ['files', { files: 4 }], ['labels', { labels: [] }], ['due', { due_on: '2027-01-01' }], ['done_means', { done_means: [3, 3] }]]
  for (const [what, its] of each) expect(look(its, [...usual, what]), what).not.toBe(look({}, [...usual, what]))
  expect(look({ claim: null }, [])).toBe(look({}, []))
  expect(look({ project: 2 })).toBe(look())
  expect(look({ project: 2 }, usual, true)).not.toBe(look({}, usual, true))
})
