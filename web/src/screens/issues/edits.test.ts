import { expect, test } from 'vitest'
import { known, madeUp } from '../../gallery/made-up.ts'
import { endings, endsClaim } from './ends.ts'
import { isAsSent, isOnlyAsSent, toFlagged, toLabel, toOwner, toPriority, toProject, toStatus } from './edits.ts'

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

test('an owner is added to the others or taken off, and nobody else goes', () => {
  const to = (owner: string, isOn: boolean) => toOwner([busy, free, stuck], owner, isOn).map(({ what, changes }) => [what, changes[0]?.to])
  // TST-14 has the owner and agent-a, TST-17 has agent-b, and TST-21 has nobody.
  expect(to('agent-a', true)).toEqual([
    [{ issue: 'TST-17' }, { add: ['agent-a'], remove: [] }],
    [{ issue: 'TST-21' }, { add: ['agent-a'], remove: [] }],
  ])
  expect(to('agent-a', false)).toEqual([[{ issue: 'TST-14' }, { add: [], remove: ['agent-a'] }]])
  expect(to('agent-d', false)).toEqual([])
})

test('an issue is as it was sent only once all of it is so', () => {
  const [status] = toStatus([free], [7], known)
  const [owner] = toOwner([free], 'agent-a', true)
  const [flag] = toFlagged([free], false)
  if (!status || !owner || !flag) throw new Error('Nothing was sent.')
  expect([status, owner, flag].map((one) => isAsSent(free, one))).toEqual([false, false, false])
  expect(isAsSent({ ...free, status: 7 }, status)).toBe(true)
  expect(isAsSent({ ...free, status: 8 }, status)).toBe(false)
  expect(isAsSent({ ...free, owners: ['agent-b', 'agent-a'] }, owner)).toBe(true)
  expect(isAsSent({ ...free, flags: [] }, flag)).toBe(true)
  const [gone] = toLabel([busy], 4, false, known)
  if (!gone) throw new Error('Nothing was sent.')
  expect(isAsSent(busy, gone)).toBe(false)
  expect(isAsSent({ ...busy, labels: [1] }, gone)).toBe(true)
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

test('a change is one’s own only if it came as it was sent, and nothing else with it', () => {
  const low = toPriority([free], 4)
  const done = toStatus([free], [7], known)
  const finished = { ...free, status: 7, status_kind: 'done', finished_at: 1, updated_at: 2, flags: [] }
  expect(isOnlyAsSent(free, { ...free, priority: 4, updated_at: 2 }, low)).toBe(true)
  // Not yet, and not if nothing was sent for it.
  expect(isOnlyAsSent(free, free, low)).toBe(false)
  expect(isOnlyAsSent(free, { ...free, priority: 4 }, [])).toBe(false)
  // What a status brings with it is no change of somebody else.
  expect(isOnlyAsSent(busy, { ...busy, status: 7, status_kind: 'done', finished_at: 1, claim: null, flags: [] }, toStatus([busy], [7], known))).toBe(true)
  expect(isOnlyAsSent(free, finished, done)).toBe(true)
  // An agent finished it in the same step, or gave it a label, another title or a day.
  expect(isOnlyAsSent(free, { ...finished, priority: 4 }, low)).toBe(false)
  const others: Partial<typeof free>[] = [{ labels: [3] }, { title: 'Another one' }, { due_on: '2026-12-31' }, { owners: [] }, { project: 2 }]
  for (const more of others) {
    expect(isOnlyAsSent(free, { ...free, priority: 4, ...more }, low), JSON.stringify(more)).toBe(false)
  }
  // Or took it, which only a move from here could end.
  const claim = { crew: 'agent-b', kind: 'work', since: 1, last_heard: 1, running_quiet: false }
  expect(isOnlyAsSent(free, { ...free, priority: 4, claim }, low)).toBe(false)
  expect(isOnlyAsSent(free, { ...free, labels: [3], claim: null }, toLabel([free], 3, true, known))).toBe(true)
})

test('taking off a label doesn’t explain another label coming or going', () => {
  const remove = toLabel([busy], 4, false, known)
  expect(isOnlyAsSent(busy, { ...busy, labels: [1] }, remove)).toBe(true)
  expect(isOnlyAsSent(busy, { ...busy, labels: [1, 3] }, remove)).toBe(false)
  expect(isOnlyAsSent(busy, { ...busy, labels: [] }, remove)).toBe(false)
})

test('adding an owner leaves the others, in any order', () => {
  const add = toOwner([free], 'agent-a', true)
  expect(isOnlyAsSent(free, { ...free, owners: ['agent-a', 'agent-b'] }, add)).toBe(true)
  expect(isOnlyAsSent(free, { ...free, owners: ['agent-a'] }, add)).toBe(false)
})

test('of a thing that was sent twice, only the last one has to have come', () => {
  const twice = [...toPriority([free], 4), ...toPriority([{ ...free, priority: 4 }], 1)]
  expect(isOnlyAsSent(free, { ...free, priority: 1 }, twice)).toBe(true)
  expect(isOnlyAsSent(free, { ...free, priority: 4 }, twice)).toBe(false)
  // Two labels, one after the other: both have to be there.
  const labels = [...toLabel([free], 3, true, known), ...toLabel([free], 4, true, known)]
  expect(isOnlyAsSent(free, { ...free, labels: [3, 4] }, labels)).toBe(true)
  expect(isOnlyAsSent(free, { ...free, labels: [4] }, labels)).toBe(false)
  // And two different things: both, and nothing else.
  const both = [...toPriority([free], 4), ...toStatus([free], [7], known)]
  expect(isOnlyAsSent(free, { ...free, priority: 4, status: 7, status_kind: 'done', finished_at: 1 }, both)).toBe(true)
  expect(isOnlyAsSent(free, { ...free, priority: 4 }, both)).toBe(false)
})
