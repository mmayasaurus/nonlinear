import { expect, test } from 'vitest'
import { known, madeUp } from '../../gallery/made-up.ts'
import { flagKind, flagKinds, type FlagKind } from '../../icons/marks.tsx'
import type { Flag } from '../../wire/Flag.ts'
import { confirmed, endings, endsClaim } from './ends.ts'
import { fromSeen, isAllAsSent, isAsSent, isOnlyAsSent, toFlagged, toLabel, toOwner, toPriority, toProject, toStatus } from './edits.ts'
import { ownEdit, type OwnValues } from '../table/own.ts'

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
  // An agent changes the priority and another issue leaves the selection while the menu is open.
  const now = [{ ...busy, priority: 4 }]
  expect(fromSeen(toPriority(now, 1), [stuck, busy])).toEqual([
    { what: { issue: busy.id }, changes: [{ field: 'priority', from: 1, to: 1 }] },
  ])
  expect(toFlagged([stuck, busy], true)).toEqual([
    { what: { issue: 'TST-14' }, changes: [{ field: 'flagged', from: false, to: true }] },
  ])
  expect(toFlagged([stuck], false)[0]?.changes).toEqual([{ field: 'flagged', from: true, to: false }])
})

test('the status says who had the issue when it was picked', () => {
  const claim = { crew: 'agent-a', since: 7, kind: 'work', last_heard: 8, ends_at: 100, running_quiet: false }
  const [edit] = toStatus([{ ...busy, claim }], [7], known)
  expect(edit?.changes).toEqual([{ field: 'status', from: { status: busy.status, had: { crew: 'agent-a', since: 7 } }, to: 7 }])
})

test('a question asked again sends the claim the owner said yes to', () => {
  const edits = toStatus([busy, free], [7], known)
  const claim = { crew: 'agent-a', since: 9, kind: 'work', last_heard: 10, ends_at: 100, running_quiet: false }
  const now = [{ ...busy, claim }, free]
  expect(confirmed(edits, endings(now, edits, known))).toEqual(toStatus(now, [7], known))
  // Saying yes to ending the claim doesn't say yes to overwriting another status.
  const moved = [{ ...busy, status: 5, status_kind: 'review', claim }, free]
  expect(confirmed(edits, endings(moved, edits, known))).toEqual(toStatus(now, [7], known))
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
  // "Bug" came while the menu was open. It isn't taken off unasked: the core sees it, and refuses.
  expect(toLabel([busy], 2, true, known, [{ ...busy, labels: [4] }])[0]?.changes[0]).toEqual({ field: 'labels', from: { add: [4], remove: [] }, to: { add: [2], remove: [] } })
  expect(toLabel([busy, free], 1, false, known)).toEqual([
    { what: { issue: 'TST-14' }, changes: [{ field: 'labels', from: { add: [1, 4], remove: [] }, to: { add: [], remove: [1] } }] },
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
  const finished = { ...free, status: 7, status_kind: 'done', finished_at: 1, updated_at: 2 }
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
  const claim = { crew: 'agent-b', kind: 'work', since: 1, last_heard: 1, ends_at: 100, running_quiet: false }
  expect(isOnlyAsSent(free, { ...free, priority: 4, claim }, low)).toBe(false)
  expect(isOnlyAsSent(free, { ...free, labels: [3], claim: null }, toLabel([free], 3, true, known))).toBe(true)
  // A milestone goes with its project, and comes back with it.
  const inOne = { ...free, project: 1, milestone: 5 }
  const out: Partial<typeof inOne> = { ...inOne, project: 2 }
  delete out.milestone
  expect(isOnlyAsSent(inOne, out as typeof free, toProject([inOne], 2))).toBe(true)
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

test('a move explains only a claim that it ends', () => {
  if (!busy.claim) throw new Error('Nobody has this issue.')
  const review = { ...busy, status: 5, status_kind: 'review' }
  const move = toStatus([busy], [5], known)
  const other = { ...busy.claim, crew: 'agent-b' }
  expect(isOnlyAsSent(busy, review, move)).toBe(true)
  const heard = { ...busy.claim, last_heard: busy.claim.last_heard + 1 }
  expect(isOnlyAsSent(busy, { ...review, claim: heard }, move)).toBe(true)
  expect(isOnlyAsSent(busy, { ...review, claim: other }, move)).toBe(false)
  expect(isOnlyAsSent(busy, { ...review, claim: null }, move)).toBe(false)
  const check = { ...busy, status: 6, status_kind: 'needs_check' }
  const send = toStatus([busy], [6], known)
  expect(isOnlyAsSent(busy, { ...check, claim: null }, send)).toBe(true)
  expect(isOnlyAsSent(busy, { ...check, claim: { ...other, kind: 'check' } }, send)).toBe(false)
})

test('a new place in the column can come with a status, but not with a priority', () => {
  const moved = { ...busy, order: 9 }
  expect(isOnlyAsSent(busy, { ...moved, status: 5, status_kind: 'review' }, toStatus([busy], [5], known))).toBe(true)
  expect(isOnlyAsSent(busy, { ...moved, priority: 3 }, toPriority([busy], 3))).toBe(false)
})

test('your flag stays when an issue finishes, and only changes when sent', () => {
  const off = { ...free, flags: [] }
  expect(isOnlyAsSent(free, off, toFlagged([free], false))).toBe(true)
  expect(isOnlyAsSent(off, free, toFlagged([off], true))).toBe(true)
  const done = { ...free, status: 7, status_kind: 'done', finished_at: 1 }
  expect(isOnlyAsSent(free, done, toStatus([free], [7], known))).toBe(true)
  expect(isOnlyAsSent(done, free, toStatus([done], [free.status], known))).toBe(true)
  expect(isOnlyAsSent(done, { ...done, flags: [] }, toFlagged([done], false))).toBe(true)
  expect(isOnlyAsSent(free, { ...off, status: 4, status_kind: 'progress' }, toStatus([free], [4], known))).toBe(false)
  expect(isOnlyAsSent(off, { ...free, priority: 4 }, toPriority([off], 4))).toBe(false)
})

test('each field of a row says whether its change can come with a priority', () => {
  // A new field needs an example here, even if it is only a time.
  const changes: { [K in keyof typeof free]-?: [(typeof free)[K], boolean] } = {
    fields: [{ 1: true }, false], id: ['TST-18', false], team: ['OTH', false], title: ['New words', false], status: [5, false],
    status_kind: ['review', false], priority: [4, true], type: ['bug', false], area: ['core', false],
    cycle: [1, false], estimate: [5, false], project: [2, false], milestone: [3, false], parent: ['TST-14', false], labels: [[1], false], owners: [[], false],
    claim: [busy.claim, false], next_for: [{ crew: 'agent-a', since: 1 }, false], flags: [[], false], done_means: [[1, 2], false], children: [[1, 3], false],
    files: [1, false], pulls: [[{ repo: 'a/b', number: 1, state: 'open', from_outside: false }], false], pulls_in_all: [1, false],
    comments: [1, false], starts_on: ['2026-12-01', false], began_at: [3, false], blocked_by: [['TST-99'], false], due_on: ['2026-12-31', false], order: [3, false],
    outside: [true, false], created_by: ['agent-a', false], created_at: [1, false], updated_at: [2, true], status_since: [1, false], finished_at: [1, false],
  }
  expect(Object.keys(changes).sort()).toEqual(Object.keys({ fields: undefined, next_for: undefined, milestone: undefined, cycle: undefined, estimate: undefined, ...free }).sort())
  const sent = toPriority([free], 4)
  for (const [field, [value, own]] of Object.entries(changes)) {
    expect(isOnlyAsSent(free, { ...free, priority: 4, [field]: value }, sent), field).toBe(own)
  }
})

test('a pick-one change says which labels each issue had, even when there were none', () => {
  const swaps = toLabel([busy, free], 2, true, known)
  expect(swaps.map(({ changes }) => changes[0])).toEqual([
    { field: 'labels', from: { add: [1, 4], remove: [] }, to: { add: [2], remove: [1] } },
    { field: 'labels', from: { add: [], remove: [] }, to: { add: [2], remove: [] } },
  ])
})

test('adding and removing an owner say who was there on each issue', () => {
  expect(toOwner([busy, stuck], 'agent-b', true).map(({ changes }) => changes[0]?.from)).toEqual([
    { add: ['owner', 'agent-a'], remove: [] }, { add: [], remove: [] },
  ])
  expect(toOwner([free], 'agent-b', false)[0]?.changes[0]?.from).toEqual({ add: ['agent-b'], remove: [] })
})

// Every flag on the wire needs an example. Overdue is worked out here from the day.
const flags = {
  stuck: 'stuck', waiting_on_you: 'waiting_on_you', needs_your_check: 'needs_your_check',
  needs_owner: 'needs_owner', running_quiet: 'running_quiet', blocked: { blocked: { by: ['TST-21'] } },
  same_files: { same_files: { with: ['TST-28'] } }, flagged: 'flagged',
} satisfies Record<Exclude<FlagKind, 'overdue'>, Flag>

test('a priority edit explains no flag coming or going', () => {
  expect(Object.values(flags).map(flagKind)).toEqual(flagKinds.filter((kind) => kind !== 'overdue'))
  const sent = toPriority([busy], 4)
  for (const flag of Object.values(flags)) {
    const marked = { ...busy, flags: [flag] }
    expect(isOnlyAsSent(busy, { ...marked, priority: 4 }, sent), flagKind(flag)).toBe(false)
    expect(isOnlyAsSent(marked, { ...busy, priority: 4 }, sent), flagKind(flag)).toBe(false)
  }
})

test('the issues in a flag count even when the kind stays the same', () => {
  const sent = toPriority([busy], 4)
  const changed = (from: Flag, to: Flag) => isOnlyAsSent({ ...busy, flags: [from] }, { ...busy, priority: 4, flags: [to] }, sent)
  expect(changed(flags.blocked, { blocked: { by: ['TST-21'] } })).toBe(true)
  expect(changed(flags.blocked, { blocked: { by: ['TST-23'] } })).toBe(false)
  expect(changed(flags.same_files, { same_files: { with: ['TST-28', 'TST-21'] } })).toBe(false)
})

test('a move explains only the flags that follow from the status or the claim it ends', () => {
  const move = (before: typeof busy, status: number, status_kind: string, flags: Flag[]) =>
    isOnlyAsSent(before, { ...before, status, status_kind, flags, claim: null }, toStatus([before], [status], known))
  const quiet = row('TST-34')
  expect(move(quiet, 3, 'todo', [])).toBe(true)
  expect(move(quiet, 6, 'needs_check', ['needs_your_check'])).toBe(true)
  expect(move(row('TST-6'), 5, 'review', ['needs_owner'])).toBe(true)
  expect(move(row('TST-9'), 3, 'todo', ['waiting_on_you'])).toBe(true)
  expect(move(stuck, 7, 'done', ['flagged'])).toBe(true)
  expect(move(stuck, 7, 'done', [])).toBe(false)
  expect(move(stuck, 3, 'todo', ['waiting_on_you', 'flagged'])).toBe(false)
  expect(move(row('TST-9'), 3, 'todo', [])).toBe(false)
  expect(move(quiet, 3, 'todo', [flags.blocked])).toBe(false)
  expect(isOnlyAsSent(busy, { ...busy, status: 5, status_kind: 'review', flags: ['running_quiet'] }, toStatus([busy], [5], known))).toBe(false)
})

test('reopening can reveal a blocker or a question, but finishing cleared Stuck', () => {
  const done = row('TST-40')
  const sent = toStatus([done], [3], known)
  const open = { ...done, status: 3, status_kind: 'todo', finished_at: null }
  expect(isOnlyAsSent(done, { ...open, flags: ['waiting_on_you', flags.blocked] }, sent)).toBe(true)
  expect(isOnlyAsSent(done, { ...open, flags: ['flagged'] }, sent)).toBe(false)
  expect(isOnlyAsSent(done, { ...open, flags: ['stuck'] }, sent)).toBe(false)
})

const withFields = (base: typeof free, fields: OwnValues) => ({ ...base, fields })

test('a change by an agent to another field of one’s own counts as a change by others', () => {
  const before = withFields(free, { 1: 10, 2: 6 })
  const editTwo = [ownEdit(before, { id: 2 }, 6, 9)]
  expect(isOnlyAsSent(before, withFields(free, { 1: 10, 2: 9 }), editTwo)).toBe(true)
  // An agent changed field 1, added field 3, or cleared field 1 in the same step.
  expect(isOnlyAsSent(before, withFields(free, { 1: 11, 2: 9 }), editTwo)).toBe(false)
  expect(isOnlyAsSent(before, withFields(free, { 1: 10, 2: 9, 3: true }), editTwo)).toBe(false)
  expect(isOnlyAsSent(before, withFields(free, { 2: 9 }), editTwo)).toBe(false)
  // Clearing an edited field removes it from `fields`.
  expect(isOnlyAsSent(before, withFields(free, { 1: 10 }), [ownEdit(before, { id: 2 }, 6, null)])).toBe(true)
  // The same holds for a built-in edit, as on lists, the board and the table alike.
  const low = toPriority([before], 4)
  expect(isOnlyAsSent(before, withFields({ ...free, priority: 4 }, { 1: 10, 2: 6 }), low)).toBe(true)
  expect(isOnlyAsSent(before, withFields({ ...free, priority: 4 }, { 1: 11, 2: 6 }), low)).toBe(false)
  expect(isOnlyAsSent(before, withFields({ ...free, priority: 4 }, { 1: 10, 2: 6, 3: true }), low)).toBe(false)
  expect(isOnlyAsSent(before, withFields({ ...free, priority: 4 }, { 2: 6 }), low)).toBe(false)
  expect(isOnlyAsSent(free, withFields({ ...free, priority: 4 }, { 1: 10 }), toPriority([free], 4))).toBe(false)
})

test('a multi-choice field of one’s own is compared by what was added and taken out', () => {
  const before = withFields(free, { 1: 10, 7: [70] })
  const add71 = [ownEdit(before, { id: 7 }, { add: [70], remove: [] }, { add: [71], remove: [] })]
  // Order doesn't matter, but an extra addition or a removal by an agent does.
  expect(isOnlyAsSent(before, withFields(free, { 1: 10, 7: [71, 70] }), add71)).toBe(true)
  expect(isOnlyAsSent(before, withFields(free, { 1: 10, 7: [70, 71, 72] }), add71)).toBe(false)
  expect(isOnlyAsSent(before, withFields(free, { 1: 10, 7: [71] }), add71)).toBe(false)
  expect(isOnlyAsSent(before, withFields(free, { 1: 11, 7: [70, 71] }), add71)).toBe(false)
  // Taking off the last choice leaves the field out of `fields`.
  const drop70 = [ownEdit(before, { id: 7 }, { add: [70], remove: [] }, { add: [], remove: [70] })]
  expect(isOnlyAsSent(before, withFields(free, { 1: 10 }), drop70)).toBe(true)
  expect(isOnlyAsSent(before, withFields(free, { 1: 10, 7: [72] }), drop70)).toBe(false)
})

test('several edits to fields of one’s own combine per field', () => {
  const before = withFields(free, { 1: 10, 2: 6, 7: [70] })
  // Two different fields of one's own: both must have landed.
  const twoFields = [ownEdit(before, { id: 1 }, 10, 11), ownEdit(before, { id: 2 }, 6, 9)]
  expect(isAllAsSent(withFields(free, { 1: 11, 2: 9, 7: [70] }), twoFields)).toBe(true)
  expect(isAllAsSent(withFields(free, { 1: 10, 2: 9, 7: [70] }), twoFields)).toBe(false)
  expect(isOnlyAsSent(before, withFields(free, { 1: 11, 2: 9, 7: [70] }), twoFields)).toBe(true)
  expect(isOnlyAsSent(before, withFields(free, { 1: 10, 2: 9, 7: [70] }), twoFields)).toBe(false)
  // Same scalar field twice: only the last value counts.
  const sameField = [ownEdit(before, { id: 2 }, 6, 7), ownEdit(before, { id: 2 }, 7, 9)]
  expect(isOnlyAsSent(before, withFields(free, { 1: 10, 2: 9, 7: [70] }), sameField)).toBe(true)
  expect(isOnlyAsSent(before, withFields(free, { 1: 10, 2: 7, 7: [70] }), sameField)).toBe(false)
  // Same multi-choice field twice: additions and removals combine in order.
  const choices = [
    ownEdit(before, { id: 7 }, { add: [70], remove: [] }, { add: [71], remove: [] }),
    ownEdit(before, { id: 7 }, { add: [70, 71], remove: [] }, { add: [72], remove: [70] }),
  ]
  expect(isAllAsSent(withFields(free, { 1: 10, 2: 6, 7: [71, 72] }), choices)).toBe(true)
  expect(isAllAsSent(withFields(free, { 1: 10, 2: 6, 7: [72] }), choices)).toBe(false)
  expect(isOnlyAsSent(before, withFields(free, { 1: 10, 2: 6, 7: [71, 72] }), choices)).toBe(true)
  expect(isOnlyAsSent(before, withFields(free, { 1: 10, 2: 6, 7: [70, 71, 72] }), choices)).toBe(false)
  // Adding and then taking back the same choice.
  const back = [
    ownEdit(before, { id: 7 }, { add: [70], remove: [] }, { add: [71], remove: [] }),
    ownEdit(before, { id: 7 }, { add: [70, 71], remove: [] }, { add: [], remove: [71] }),
  ]
  expect(isAllAsSent(withFields(free, { 1: 10, 2: 6, 7: [70] }), back)).toBe(true)
  expect(isOnlyAsSent(before, withFields(free, { 1: 10, 2: 6, 7: [70] }), back)).toBe(true)
  expect(isOnlyAsSent(before, withFields(free, { 1: 10, 2: 6, 7: [70, 72] }), back)).toBe(false)
})
