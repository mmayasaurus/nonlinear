import { expect, test } from 'vitest'
import type { InboxKind } from '../../wire/InboxKind.ts'
import type { InboxLine } from '../../wire/InboxLine.ts'
import { sayInbox, sortInbox } from './lines.ts'

const line = (id: number, kind: InboxKind, more: Partial<InboxLine> = {}): InboxLine => ({
  id, at: id, kind, issue: 'TST-1', ask: null, by: 'agent-a', text: null, outside: false, pull: null, checked: false, count: 1, read_at: null, done_at: null, ...more,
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
  const waits = (['asked', 'reported', 'needs_your_check', 'from_nonlinear'] as const).map((kind, id) => line(id, kind))
  expect(sortInbox(waits, 0)).toEqual({ look: [], well: [], before: [] })
})

test('several of the same are one line that says how many', () => {
  expect(sayInbox(line(1, 'stuck', { count: 3 }))).toBe('agent-a is stuck, 3 times')
  expect(sayInbox(line(1, 'pull_merged', { pull: 29 }))).toBe('Pull request 29 is merged')
  expect(sayInbox(line(1, 'finished', { by: null }))).toBe('Somebody finished it')
})

test('an issue that an agent checked and that is done went well, and says who checked it', () => {
  const checked = line(4, 'finished', { by: 'agent-d', checked: true })
  expect(sayInbox(checked)).toBe('agent-d checked it, and it is done')
  expect(ids(sortInbox([checked], 0).well)).toEqual([4])
})
