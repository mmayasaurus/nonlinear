import { expect, test } from 'vitest'
import type { InboxKind } from '../../wire/InboxKind.ts'
import type { InboxLine } from '../../wire/InboxLine.ts'
import { sayInbox, sortInbox, type NewsLine } from './lines.ts'

const line = (id: number, kind: InboxKind, more: Partial<InboxLine> = {}): InboxLine => ({
  id, at: id, kind, issue: 'TST-1', ask: null, by: 'agent-a', text: null, outside: false, pull: null, checked: false, count: 1, read_at: null, done_at: null, ...more,
})
const ids = (lines: NewsLine[]) => lines.map(({ id }) => id)

test('what may need a look comes first, and only what was read before this visit stands below', () => {
  const lines = [line(1, 'finished', { read_at: 2 }), line(2, 'finished'), line(5, 'stuck', { read_at: 6 }), line(6, 'pull_merged'), line(7, 'sent_back'), line(8, 'finished'), line(9, 'needs_somebody')]
  const { look, well, before } = sortInbox([...lines, line(10, 'woke'), line(11, 'reaction')], 5)
  expect(ids(look)).toEqual([11, 10, 9, 7, 5])
  expect(ids(well)).toEqual([8, 6, 2])
  expect(ids(before)).toEqual([1])
})

test('what waits for the owner is never here as well', () => {
  const waits = (['asked', 'reported', 'needs_your_check', 'from_nonlinear', 'new_folder'] as const).map((kind, id) => line(id, kind))
  expect(sortInbox(waits, 0)).toEqual({ suggested: [], look: [], well: [], before: [] })
})

test('several of the same are one line that says how many', () => {
  expect(sayInbox(line(1, 'stuck', { count: 3 }))).toBe('agent-a got stuck, 3 times')
  expect(sayInbox(line(1, 'pull_merged', { pull: 29 }))).toBe('Pull request 29 was merged')
  expect(sayInbox(line(1, 'finished', { by: null }))).toBe('Somebody completed an issue')
})

test('a draft and a correction of what is out are told apart', () => {
  expect(sayInbox(line(1, 'update_drafted'))).toBe('agent-a drafted a project update')
  expect(sayInbox(line(1, 'update_drafted', { update: 4 }))).toBe('agent-a edited a project update')
})

test('an issue that an agent checked and that is done went well, and says who checked it', () => {
  const checked = line(4, 'finished', { by: 'agent-d', checked: true })
  expect(sayInbox(checked)).toBe('agent-d checked it, and it passed')
  expect(ids(sortInbox([checked], 0).well)).toEqual([4])
})

test('two agents that went back and forth may need a look, and say how often', () => {
  const circle = { room: { issue: 'TST-34' }, room_name: 'TST-34', between: ['agent-a', 'agent-b'] as [string, string], rounds: 3, at: 5, said: [] }
  const one: NewsLine = { ...line(5, 'other'), kind: 'went_in_circles', circle }
  expect(ids(sortInbox([one, line(4, 'finished')], 0).look)).toEqual([5])
  expect(sayInbox(one)).toBe('Went back and forth 3 times')
  expect(sayInbox({ ...one, circle: { ...circle, rounds: 1 } })).toBe('Went back and forth once')
})
