import { expect, test } from 'vitest'
import { known, madeUp } from '../../gallery/made-up.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { cardLook } from './row.tsx'
import { waited } from './words.tsx'
import type { Known, Show } from './view.ts'

test('the wait counts local dates, even across a short night or a clock set back', () => {
  const since = new Date(2026, 2, 7, 23, 59).getTime()
  expect(waited(since, '2026-03-06')).toBe('Today')
  expect(waited(since, '2026-03-08')).toBe('1 day')
  expect(waited(since, '2026-03-10')).toBe('3 days')
  expect(waited(since, '2026-03-21')).toBe('2 weeks')
})

const usual: readonly Show[] = ['number', 'priority', 'who']

test('a card looks different by what can make it higher, and only if the view shows that', () => {
  const card = madeUp.find(({ id }) => id === 'TST-14')
  if (!card) throw new Error('Nothing made up is called TST-14.')
  const look = (more: Partial<IssueRow> = {}, show = usual, showsProject = false) => cardLook({ ...card, ...more }, { show, known, showsProject })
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
  expect(look({ owners: ['owner'] }, ['owner'])).not.toBe(look({ owners: [] }, ['owner']))
  expect(look({ owners: ['owner'] })).toBe(look({ owners: [] }))
  expect(look({ claim: null }, [])).toBe(look({}, []))
  expect(look({ project: 2 })).toBe(look())
  expect(look({ project: 2 }, usual, true)).not.toBe(look({}, usual, true))
})

test('a label or a project with another name makes a card look different, as far as the card shows it', () => {
  const card = madeUp.find(({ id }) => id === 'TST-14')
  if (!card) throw new Error('Nothing made up is called TST-14.')
  const row = { ...card, labels: [1, 4, 2] }
  const show: readonly Show[] = [...usual, 'labels']
  const look = (its: Partial<Known> = {}, shown = show, showsProject = true) => cardLook(row, { show: shown, known: { ...known, ...its }, showsProject })
  const called = (id: number) => ({ labels: known.labels.map((one) => (one.id === id ? { ...one, name: 'A name that needs a line of its own' } : one)) })
  expect(look(called(1))).not.toBe(look())
  expect(look(called(4))).not.toBe(look())
  // The third label is only counted, and nobody sees the one that the issue doesn't have.
  expect(look(called(2))).toBe(look())
  expect(look(called(3))).toBe(look())
  expect(look(called(1), usual)).toBe(look({}, usual))
  const projects = known.projects.map((one) => (one.id === row.project ? { ...one, name: 'A project with a long name' } : one))
  expect(look({ projects })).not.toBe(look())
  expect(look({ projects }, show, false)).toBe(look({}, show, false))
  // A color takes no room.
  expect(look({ labels: known.labels.map((one) => ({ ...one, color: '#123456' })) })).toBe(look())
})

test('a card that moved on for the third time says so, and that can make it higher', () => {
  const [card] = madeUp
  if (!card) throw new Error('Nothing is made up.')
  const look = (times?: number) => cardLook(card, { show: usual, known, movedOn: new Map(times === undefined ? [] : [[card.id, times]]) })
  expect(look(2)).toBe(look())
  expect(look(3)).not.toBe(look())
  expect(look(4)).not.toBe(look(3))
})
