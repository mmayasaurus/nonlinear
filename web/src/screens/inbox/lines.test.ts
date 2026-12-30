import { expect, test } from 'vitest'
import { countUnread, sayInbox, sortInbox, type InboxKind, type InboxLine } from './lines.ts'

const line = (id: number, kind: InboxKind, more: Partial<InboxLine> = {}): InboxLine => ({
  id, at: id, kind, issue: 'TST-1', by: 'agent-a', text: null, pull: null, count: 1, read_at: null, ...more,
})
const ids = (lines: InboxLine[]) => lines.map(({ id }) => id)

test('what may need a look comes first, and what was there before stands below', () => {
  const lines = [line(1, 'finished'), line(5, 'stuck'), line(6, 'pull_merged'), line(7, 'sent_back'), line(8, 'finished'), line(9, 'needs_somebody')]
  const { look, well, before } = sortInbox(lines, 5)
  expect(ids(look)).toEqual([9, 7, 5])
  expect(ids(well)).toEqual([8, 6])
  expect(ids(before)).toEqual([1])
})

test('what waits for the owner is never here as well', () => {
  const waits = (['asked', 'reported', 'needs_your_check', 'from_nonlinear', 'new_folder'] as const).map((kind, id) => line(id, kind))
  expect(sortInbox(waits, 0)).toEqual({ look: [], well: [], before: [] })
  expect(countUnread([...waits, line(8, 'stuck'), line(9, 'finished', { read_at: 10 })])).toBe(1)
})

test('several of the same are one line that says how many', () => {
  expect(sayInbox(line(1, 'stuck', { count: 3 }))).toBe('agent-a is stuck, 3 times')
  expect(sayInbox(line(1, 'pull_merged', { pull: 29 }))).toBe('Pull request 29 is merged')
  expect(sayInbox(line(1, 'finished', { by: null }))).toBe('Somebody finished it')
})

test('an issue that an agent checked and that is done went well, and says who checked it', () => {
  const checked = line(4, 'checked', { by: 'agent-d' })
  expect(sayInbox(checked)).toBe('agent-d checked it, and it is done')
  expect(ids(sortInbox([checked], 0).well)).toEqual([4])
})

test('two agents that went back and forth may need a look, and say how often', () => {
  const circle = { room: { issue: 'TST-34' }, room_name: 'TST-34', between: ['agent-a', 'agent-b'] as [string, string], rounds: 3, at: 5, said: [] }
  const one = line(5, 'went_in_circles', { circle })
  expect(ids(sortInbox([one, line(4, 'finished')], 0).look)).toEqual([5])
  expect(sayInbox(one)).toBe('Went back and forth 3 times')
  expect(sayInbox({ ...one, circle: { ...circle, rounds: 1 } })).toBe('Went back and forth once')
})
