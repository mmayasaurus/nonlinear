import { expect, test } from 'vitest'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { Group } from './arrange.ts'
import { canCarry, orderWhy, pickUp, putDown, statusIn, step, withCarried, type Carried } from './carry.ts'
import { nothingKnown, usualView, type Known } from './view.ts'

const status = (id: number, kind: string) => ({ id, name: kind, kind, hidden: false })
const team = (id: number, prefix: string, statuses: Known['teams'][number]['statuses']) => ({ id, prefix, name: prefix, statuses, proof_rules: {}, who_checks: [{ project: null, type: null, issues: 'other_kind' as const, pulls: null }], repos: [] })
const known: Known = { ...nothingKnown, teams: [
  team(1, 'TST', [status(1, 'todo'), status(2, 'progress'), status(3, 'review')]),
  // This one has no status in the last column.
  team(2, 'WEB', [status(11, 'todo'), status(12, 'progress')]),
] }
const row = (id: string, its: number, more: Partial<IssueRow> = {}) => ({ id, team: id.split('-')[0], status: its, claim: null, ...more }) as IssueRow
const column = (kind: string, statuses: number[], rows: IssueRow[]): Group => ({ id: kind, of: { by: 'status', kind, name: kind, statuses }, rows })
const groups = [
  column('todo', [1, 11], [row('TST-1', 1), row('WEB-1', 11), row('TST-2', 1), row('TST-3', 1)]),
  column('progress', [2, 12], [row('TST-4', 2)]),
  column('review', [3], []),
]
const take = (id: string) => pickUp(groups, id, 'keys') as Carried
const ids = (all: readonly Group[]) => all.map(({ rows }) => rows.map(({ id }) => id).join(' '))
const go = (from: Carried, ...ways: Parameters<typeof step>[2][]) => ways.reduce((now, way) => step(groups, now, way, known, true), from)

test('only a board of statuses has cards to move', () => {
  expect(canCarry({ ...usualView, layout: 'board' })).toBe(true)
  expect(canCarry(usualView)).toBe(false)
  expect(canCarry({ ...usualView, layout: 'board', groupBy: 'who' })).toBe(false)
})

test('a card that is held stands where it is held, and comes back if nothing is put down', () => {
  expect(ids(withCarried(groups, take('TST-2')))).toEqual(ids(groups))
  expect(ids(withCarried(groups, go(take('TST-2'), 'right')))).toEqual(['TST-1 WEB-1 TST-3', 'TST-4 TST-2', ''])
  expect(ids(withCarried(groups, null))).toEqual(ids(groups))
})

test('an agent moves it, or takes it off the board: it stays in the hand, and shows what changed', () => {
  const held = go(take('TST-2'), 'up')
  const moved = [column('todo', [1, 11], [row('TST-1', 1)]), column('progress', [2, 12], []), column('review', [3], [row('TST-2', 3, { title: 'New' })])]
  expect(ids(withCarried(moved, held))).toEqual(['TST-1 TST-2', '', ''])
  expect(withCarried(moved, held)[0]?.rows[1]?.title).toBe('New')
  expect(ids(withCarried([column('todo', [1, 11], []), column('progress', [2], []), column('review', [3], [])], held))).toEqual(['TST-2', '', ''])
})

test('the arrows stop at the edges, and pass by a column that its team doesn’t have', () => {
  expect(go(take('TST-1'), 'up')).toEqual(take('TST-1'))
  expect(go(take('TST-3'), 'down')).toEqual(take('TST-3'))
  expect(go(take('TST-1'), 'left')).toEqual(take('TST-1'))
  expect(go(take('WEB-1'), 'right', 'right').to).toBe('progress')
  expect(statusIn(groups[2] as Group, 'WEB', known)).toBeUndefined()
  // Where the order isn't by hand, up and down mean nothing.
  expect(step(groups, take('TST-2'), 'up', known, false)).toEqual(take('TST-2'))
})

test('what is sent says what was seen: the status, who had it, and the card of the same team above it', () => {
  const claimed = groups.map((group) => ({ ...group, rows: group.rows.map((one) => (one.id === 'TST-2' ? { ...one, claim: { crew: 'agent-a', kind: 'work', since: 5, last_heard: 6, ends_at: 7, running_quiet: false } } : one)) }))
  const held = pickUp(claimed, 'TST-2', 'keys') as Carried
  expect(putDown(claimed, { ...held, to: 'progress', at: 1 }, known, true)).toEqual({ id: 'TST-2', from: 1, status: 2, after: 'TST-4', had: { crew: 'agent-a', since: 5 } })
  expect(putDown(groups, { ...take('TST-3'), at: 2 }, known, true)).toEqual({ id: 'TST-3', from: 1, status: 1, after: 'TST-1', had: null })
  // Sorted in another way, it goes to the top: no place in the column can be seen.
  expect(putDown(groups, { ...take('TST-3'), to: 'progress', at: 1 }, known, false)?.after).toBeNull()
})

test('nothing is sent for a card that is put down where it stood, or where it can’t be', () => {
  expect(putDown(groups, take('TST-2'), known, true)).toBeNull()
  // Only the card of another team is between the two places.
  expect(putDown(groups, { ...take('TST-2'), at: 1 }, known, true)).toBeNull()
  expect(putDown(groups, { ...take('TST-3'), at: 0 }, known, false)).toBeNull()
  expect(putDown(groups, { ...take('WEB-1'), to: 'review', at: 0 }, known, true)).toBeNull()
})

test('orderWhy explains every non-hand sort and says nothing for By hand', () => {
  expect(orderWhy('hand')).toBeUndefined()
  expect(orderWhy('priority')).toBe('The order is by priority. Choose “By hand” to change it.')
  expect(orderWhy('due')).toBe('The order is by due date. Choose “By hand” to change it.')
})
