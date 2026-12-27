import { expect, test } from 'vitest'
import { known, madeUp } from '../../gallery/made-up.ts'
import { endings, endsClaim } from './ends.ts'
import { toFlagged, toLabel, toOwner, toPriority, toProject, toStatus } from './edits.ts'

function row(id: string) {
  const found = madeUp.find((one) => one.id === id)
  if (!found) throw new Error(`Nothing made up is called ${id}.`)
  return found
}
const [stuck, busy, free] = [row('TST-21'), row('TST-14'), row('TST-17')]

test('each edit says what was there, and what is so already is left out', () => {
  expect(toPriority([stuck, busy], 1)).toEqual([
    { what: { issue: 'TST-21' }, changes: [{ field: 'priority', from: 2, to: 1 }] },
  ])
  expect(toProject([free], null)).toEqual([{ what: { issue: 'TST-17' }, changes: [{ field: 'project', from: 1, to: null }] }])
  expect(toFlagged([stuck, busy], true)).toEqual([
    { what: { issue: 'TST-14' }, changes: [{ field: 'flagged', from: false, to: true }] },
  ])
  expect(toFlagged([stuck], false)[0]?.changes).toEqual([{ field: 'flagged', from: true, to: false }])
})

test('a status is that of its own team', () => {
  const [team] = known.teams
  if (!team) throw new Error('There is no team.')
  const other = { ...team, prefix: 'OTH', statuses: [{ id: 30, name: 'In progress', kind: 'progress', hidden: false }] }
  const two = { ...known, teams: [team, other] }
  const theirs = { ...free, id: 'OTH-1', team: 'OTH', status: 31 }
  const changed = (ids: number[]) => toStatus([busy, free, theirs], ids, two).map(({ what, changes }) => [what, changes[0]?.to])
  // Busy has it already.
  expect(changed([4, 30])).toEqual([[{ issue: 'TST-17' }, 4], [{ issue: 'OTH-1' }, 30]])
  // The other team has no "In review".
  expect(changed([5])).toEqual([[{ issue: 'TST-14' }, 5], [{ issue: 'TST-17' }, 5]])
})

test('one owner takes the place of all others, and nobody is one too', () => {
  const to = (owner: string | null) => toOwner([busy, free, stuck], owner).map(({ what, changes }) => [what, changes[0]?.to])
  expect(to('agent-a')).toEqual([
    [{ issue: 'TST-14' }, { add: [], remove: ['owner'] }],
    [{ issue: 'TST-17' }, { add: ['agent-a'], remove: ['agent-b'] }],
    [{ issue: 'TST-21' }, { add: ['agent-a'], remove: [] }],
  ])
  expect(to(null)).toEqual([
    [{ issue: 'TST-14' }, { add: [], remove: ['owner', 'agent-a'] }],
    [{ issue: 'TST-17' }, { add: [], remove: ['agent-b'] }],
  ])
})

test('of a group with only one label the other one goes', () => {
  // TST-14 has "Bug" (1), which is in a group with "Idea" (2), and "Database" (4).
  expect(toLabel([busy, free], 2, true, known).map(({ changes }) => changes[0]?.to)).toEqual([
    { add: [2], remove: [1] }, { add: [2], remove: [] },
  ])
  expect(toLabel([busy], 3, true, known)[0]?.changes[0]?.to).toEqual({ add: [3], remove: [] })
  expect(toLabel([busy, free], 1, false, known)).toEqual([
    { what: { issue: 'TST-14' }, changes: [{ field: 'labels', from: null, to: { add: [], remove: [1] } }] },
  ])
})

test('a claim ends when its issue goes where nobody works on it, and not on the way to review', () => {
  const ends = (from: string, ...to: string[]) => to.filter((one) => endsClaim(from, one))
  const all = ['triage', 'backlog', 'todo', 'progress', 'review', 'needs_check', 'done', 'canceled', 'duplicate']
  expect(ends('progress', ...all)).toEqual(['triage', 'backlog', 'todo', 'needs_check', 'done', 'canceled', 'duplicate'])
  // Whoever checks it has another kind of claim.
  expect(ends('needs_check', ...all)).toEqual(['triage', 'backlog', 'todo', 'progress', 'review', 'done', 'canceled', 'duplicate'])
})

test('which claims would end, of several issues', () => {
  const rows = [stuck, busy, free]
  const crew = (edits: Parameters<typeof endings>[1]) => endings(rows, edits, known).map((one) => [one.row.id, one.crew, one.to.name])
  expect(crew(toStatus(rows, [3], known))).toEqual([['TST-21', 'agent-c', 'To do'], ['TST-14', 'agent-a', 'To do']])
  expect(crew(toStatus(rows, [5], known))).toEqual([])
  expect(crew(toPriority(rows, 4))).toEqual([])
})
