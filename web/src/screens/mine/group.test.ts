import { expect, test } from 'vitest'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { groupMine } from './group.ts'

const DAY = 24 * 60 * 60_000
const now = 100 * DAY
const row = (id: string, more: Partial<IssueRow>) =>
  ({ id, owners: [], flags: [], finished_at: null, status_kind: 'todo', ...more }) as unknown as IssueRow
const ids = (rows: IssueRow[]) => rows.map(({ id }) => id)

test('each issue stands once, in the first group that fits', () => {
  const rows = [
    row('TST-1', { owners: ['owner'], flags: ['flagged'] }),
    row('TST-2', { owners: ['agent-a'], flags: ['stuck', 'flagged'] }),
    row('TST-3', {}),
    row('TST-4', { owners: ['agent-a'] }),
  ]
  const { own, flagged, filed, done } = groupMine(rows, { you: 'owner', isFiled: (id) => id !== 'TST-4', now })
  expect([ids(own), ids(flagged), ids(filed), ids(done)]).toEqual([['TST-1'], ['TST-2'], ['TST-3'], []])
})

test('what got done in the last 2 weeks stands apart, the newest first', () => {
  const done = { status_kind: 'done', owners: ['owner'] }
  const rows = [
    row('TST-1', { ...done, finished_at: now - 3 * DAY }),
    row('TST-2', { ...done, finished_at: now - DAY }),
    row('TST-3', { ...done, finished_at: now - 15 * DAY }),
    row('TST-4', { ...done, finished_at: now - DAY, status_kind: 'canceled' }),
    row('TST-5', { ...done, finished_at: now - DAY, owners: [] }),
  ]
  const mine = groupMine(rows, { you: 'owner', isFiled: () => false, now })
  expect(ids(mine.done)).toEqual(['TST-2', 'TST-1'])
  expect(ids(groupMine(rows, { you: 'owner', isFiled: () => false, now, allDone: true }).done)).toEqual(['TST-2', 'TST-1', 'TST-3'])
  expect(mine.own).toEqual([])
})

test('what the owner filed or flagged and somebody else got done is among what got done', () => {
  const rows = [
    row('TST-5', { status_kind: 'done', finished_at: now - DAY, owners: ['agent-a'] }),
    row('TST-6', { status_kind: 'done', finished_at: now - DAY, owners: [] }),
    row('TST-7', { status_kind: 'done', finished_at: now - 2 * DAY, owners: ['agent-a'], flags: ['flagged'] }),
  ]
  const mine = groupMine(rows, { you: 'owner', isFiled: (id) => id === 'TST-5', now })
  expect(ids(mine.done)).toEqual(['TST-5', 'TST-7'])
})
