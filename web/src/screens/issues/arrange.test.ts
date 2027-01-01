import { expect, test } from 'vitest'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { arrange, withHidden, type Group } from './arrange.ts'
import { flagsOf } from './flags.ts'
import { usualView, type Condition, type Known, type View } from './view.ts'

const today = '2026-12-26'
/** At noon here, so many days ago. */
const daysAgo = (days: number) => new Date(2026, 11, 26 - days, 12).getTime()

const status = (id: number, name: string, kind: string, hidden = false) => ({ id, name, kind, hidden })
const team = (prefix: string, statuses: ReturnType<typeof status>[]) => ({
  id: 1, prefix, name: prefix, statuses, related_by_name: false, proof_rules: {}, who_checks: [{ project: null, type: null, issues: 'other_kind' as const, pulls: null }], repos: [],
})
const project = (id: number, name: string) => ({
  id, team: 'TST', name, goal: '', color: null, state: 'started', priority: 0, labels: [], lead: null,
  starts_on: null, due_on: null, health: null, agreement: '', orchestrator: null, shown_name: null,
})
const label = (id: number, name: string, group: string | null = null) => ({
  id, team: 'TST', group, pick_one: false, name, color: null,
})
const known: Known = {
  teams: [
    team('TST', [
      status(1, 'Triage', 'triage', true), status(2, 'Backlog', 'backlog'), status(3, 'To do', 'todo'),
      status(4, 'In progress', 'progress'), status(5, 'In review', 'review'), status(6, 'Needs a check', 'needs_check'),
      status(7, 'Done', 'done'), status(8, 'Canceled', 'canceled'),
    ]),
  ],
  projects: [project(1, 'Zebra'), project(2, 'Apple')],
  labels: [label(1, 'Bug', 'Kind'), label(2, 'Idea', 'Kind'), label(3, 'Screens')],
  crew: [],
}
const kinds: Record<number, string> = {
  1: 'triage', 2: 'backlog', 3: 'todo', 4: 'progress', 5: 'review', 6: 'needs_check', 7: 'done', 8: 'canceled', 23: 'todo',
}

function row(number: number, more: Partial<IssueRow> = {}): IssueRow {
  const on = more.status ?? 3
  return {
    id: `TST-${String(number)}`, team: 'TST', title: `Issue ${String(number)}`, status: on, status_kind: kinds[on] ?? 'todo',
    priority: 0, type: null, area: null, project: null, parent: null, labels: [], owners: [], claim: null, flags: [],
    done_means: [0, 0], children: [0, 0], files: 0, pulls: [], pulls_in_all: 0, comments: 0, starts_on: null, began_at: null, blocked_by: [], due_on: null, order: number,
    outside: false, created_by: 'owner', created_at: number, updated_at: number, status_since: number, finished_at: null, ...more,
  }
}
const claim = (crew: string) => ({ crew, kind: 'work', since: 0, last_heard: 0, ends_at: 100, running_quiet: false })

const view = (more: Partial<View> = {}): View => ({ ...usualView, ...more })
const ids = (groups: Group[]) => groups.flatMap(({ rows }) => rows.map(({ id }) => Number(id.split('-')[1])))
const shape = (groups: Group[]) => groups.map(({ id, rows }) => [id, ...ids([{ id, of: { by: 'nothing' }, rows }])])
/** The numbers of what one or more conditions leave. */
const left = (rows: IssueRow[], ...filter: Condition[]) => ids(arrange(rows, view({ filter, groupBy: 'nothing' }), today, known))

// ---------- Filters ----------

test('more than seven days in review changes at local midnight, longest first', () => {
  const rows = [row(1, { status: 5, status_since: daysAgo(7) }), row(2, { status: 5, status_since: daysAgo(8) }), row(3, { status_since: daysAgo(9) })]
  const how = view({ sortBy: 'in_status', filter: [{ by: 'status', is: true, any: [5] }, { by: 'in_status', is: true, any: [7] }] })
  expect(ids(arrange(rows, how, today, known))).toEqual([2])
  expect(ids(arrange(rows, how, '2026-12-27', known))).toEqual([2, 1])
})

test.each<[string, Omit<Condition, 'is'>, Partial<IssueRow>, Partial<IssueRow>]>([
  ['status', { by: 'status', any: [4] }, { status: 4 }, { status: 3 }],
  ['who has it', { by: 'who', any: ['agent-a'] }, { claim: claim('agent-a') }, { claim: claim('agent-b') }],
  ['owner', { by: 'owner', any: ['agent-b'] }, { owners: ['owner', 'agent-b'] }, { owners: ['owner'] }],
  ['priority', { by: 'priority', any: [1] }, { priority: 1 }, { priority: 2 }],
  ['label', { by: 'label', any: [2] }, { labels: [1, 2] }, { labels: [1] }],
  ['project', { by: 'project', any: [1] }, { project: 1 }, { project: 2 }],
  ['milestone', { by: 'milestone', any: [1] }, { milestone: 1 }, { milestone: 2 }],
  ['area', { by: 'area', any: ['web'] }, { area: 'web' }, { area: 'core' }],
  ['type', { by: 'type', any: ['chore'] }, { type: 'chore' }, { type: 'docs' }],
  ['due', { by: 'due', any: ['today'] }, { due_on: today }, { due_on: '2026-12-27' }],
  ['flag', { by: 'flag', any: ['blocked'] }, { flags: [{ blocked: { by: ['TST-9'] } }] }, { flags: ['flagged'] }],
])('a filter for %s: is, and is not', (_, condition, fits, other) => {
  const rows = [row(1, fits), row(2, other), row(3)]
  expect(left(rows, { ...condition, is: true })).toEqual([1])
  // One that has none of it isn't it either.
  expect(left(rows, { ...condition, is: false }).sort()).toEqual([2, 3])
})

test.each<[string, Condition['by'], Partial<IssueRow>]>([
  ['nobody has it', 'who', { claim: claim('agent-a') }],
  ['no owner', 'owner', { owners: ['owner'] }],
  ['no label', 'label', { labels: [1] }],
  ['no project', 'project', { project: 1 }],
  ['no area', 'area', { area: 'web' }],
  ['no type', 'type', { type: 'docs' }],
  ['no due date', 'due', { due_on: '2027-03-01' }],
  ['no flag', 'flag', { flags: ['flagged'] }],
])('has none: %s', (_, by, some) => {
  const rows = [row(1, some), row(2)]
  expect(left(rows, { by, is: true, any: [null] })).toEqual([2])
  expect(left(rows, { by, is: false, any: [null] })).toEqual([1])
})

test('priority has its own word for none', () => {
  expect(left([row(1, { priority: 3 }), row(2)], { by: 'priority', is: true, any: [0] })).toEqual([2])
})

test('one of several is enough, and all conditions have to hold', () => {
  const rows = [
    row(1, { priority: 1, area: 'web' }), row(2, { priority: 2, area: 'web' }),
    row(3, { priority: 1, area: 'core' }), row(4, { priority: 4, area: 'web' }),
  ]
  const high: Condition = { by: 'priority', is: true, any: [1, 2] }
  expect(left(rows, high)).toEqual([1, 2, 3])
  expect(left(rows, high, { by: 'area', is: true, any: ['web'] })).toEqual([1, 2])
  expect(left(rows, high, { by: 'area', is: false, any: ['web'] })).toEqual([3])
  // Nothing is chosen in it yet.
  expect(left(rows, { by: 'area', is: true, any: [] })).toEqual([1, 2, 3, 4])
})

test('due: over, today, within a week, later', () => {
  const rows = [
    row(1, { due_on: '2026-12-25' }), row(2, { due_on: today }), row(3, { due_on: '2026-12-27' }),
    row(4, { due_on: '2027-01-02' }), row(5, { due_on: '2027-01-03' }), row(6),
  ]
  const due = (...any: Condition['any']) => left(rows, { by: 'due', is: true, any })
  expect(due('overdue')).toEqual([1])
  expect(due('week')).toEqual([3, 4])
  expect(due('later')).toEqual([5])
  expect(due('overdue', 'today', null)).toEqual([1, 2, 6])
  // Finished, so nobody is late with it. But it did have a due date.
  const done = row(7, { due_on: '2026-12-25', status: 7, finished_at: daysAgo(1) })
  expect(left([done], { by: 'due', is: true, any: ['overdue', null] })).toEqual([])
})

test('overdue is a flag that the window works out, and a finished issue has none', () => {
  const late = row(1, { due_on: '2026-12-24', flags: ['stuck', 'flagged'] })
  expect(flagsOf(late, today)).toEqual(['stuck', 'overdue', 'flagged'])
  expect(flagsOf(late, '2026-12-24')).toEqual(['stuck', 'flagged'])
  const done = row(2, { due_on: '2026-12-24', status: 7, finished_at: daysAgo(1), flags: ['flagged'] })
  expect(flagsOf(done, today)).toEqual([])
  const rows = [late, row(3, { due_on: '2026-12-01' }), row(4), done]
  expect(left(rows, { by: 'flag', is: true, any: ['overdue'] })).toEqual([1, 3])
  expect(left(rows, { by: 'flag', is: true, any: [null] })).toEqual([4, 2])
})

test('finished issues: none, two weeks, all', () => {
  const rows = [
    row(1), row(2, { status: 7, finished_at: daysAgo(0) }), row(3, { status: 8, finished_at: daysAgo(14) }),
    row(4, { status: 7, finished_at: daysAgo(15) }),
  ]
  const shown = (finished: View['finished']) => ids(arrange(rows, view({ finished }), today, known)).sort()
  expect(shown('none')).toEqual([1])
  expect(shown('2 weeks')).toEqual([1, 2, 3])
  expect(shown('all')).toEqual([1, 2, 3, 4])
})

// ---------- Groups ----------

test('a list by status: what is being worked on first, and Stuck above all', () => {
  const rows = [
    row(1), row(2, { status: 4 }), row(3, { status: 4, flags: ['stuck'] }), row(4, { status: 5 }), row(5, { status: 2 }),
    row(6, { status: 6 }), row(7, { status: 7, finished_at: daysAgo(1) }), row(8, { flags: ['stuck'] }),
  ]
  expect(shape(arrange(rows, view(), today, known))).toEqual([
    ['stuck', 3, 8], ['status progress in progress', 2], ['status review in review', 4],
    ['status needs_check needs a check', 6], ['status todo to do', 1], ['status backlog backlog', 5], ['status done done', 7],
  ])
})

test('a board by status: in the order of the team, stuck ones in their column, and empty columns too', () => {
  const rows = [row(2, { status: 4 }), row(3, { status: 4, flags: ['stuck'] }), row(9, { status: 1 })]
  expect(shape(arrange(rows, view({ layout: 'board' }), today, known))).toEqual([
    ['status todo to do'], ['status progress in progress', 2, 3], ['status review in review'],
    ['status needs_check needs a check'], ['status done done'],
  ])
  // Backlog and Canceled only if something is in them, and Done only if finished ones show.
  const more = [...rows, row(5, { status: 2 }), row(8, { status: 8, finished_at: daysAgo(1) })]
  const columns = (finished: View['finished']) =>
    arrange(more, view({ layout: 'board', finished }), today, known).map(({ id }) => id.split(' ')[1])
  expect(columns('2 weeks')).toEqual(['backlog', 'todo', 'progress', 'review', 'needs_check', 'done', 'canceled'])
  expect(columns('none')).toEqual(['backlog', 'todo', 'progress', 'review', 'needs_check'])
})

test('a status that a team hides has no column, unless somebody asks for just that one', () => {
  const rows = [row(1), row(9, { status: 1 }), row(20, { status: 21, status_kind: 'todo' })]
  const some: Known = { ...known, teams: [...known.teams, team('OTH', [status(21, 'Someday', 'todo', true)])] }
  const columns = (isShown: (column: string) => boolean) =>
    shape(arrange(rows, view({ layout: 'board' }), today, withHidden(some, isShown))).filter(([, ...its]) => its.length > 0)
  expect(columns(() => false)).toEqual([['status todo to do', 1]])
  expect(columns((column) => column === 'status todo someday')).toEqual([['status todo someday', 20], ['status todo to do', 1]])
  expect(columns(() => true)).toHaveLength(3)
  // A list shows all of them anyway, and what the team says stays as it is.
  expect(ids(arrange(rows, view(), today, some)).sort()).toEqual([1, 20, 9])
  expect(some.teams.flatMap(({ statuses }) => statuses.filter(({ hidden }) => hidden))).toHaveLength(2)
})

test('statuses of two teams with the same name are one group, and one with another name is its own', () => {
  const two: Known = {
    ...known,
    teams: [...known.teams, team('OTH', [status(23, 'to do', 'todo'), status(24, 'Next', 'todo')])],
  }
  const rows = [row(1), row(2, { status: 23 }), row(3, { status: 24, status_kind: 'todo' })]
  const groups = arrange(rows, view(), today, two)
  expect(shape(groups)).toEqual([['status todo to do', 1, 2], ['status todo next', 3]])
  expect(groups[0]?.of).toEqual({ by: 'status', kind: 'todo', name: 'To do', statuses: [3, 23] })
})

test.each<[string, View['groupBy'], Partial<IssueRow>[], (string | number)[][]]>([
  ['who has it', 'who', [{ claim: claim('agent-b') }, {}, { claim: claim('agent-a') }], [['who agent-a', 3], ['who agent-b', 1], ['who', 2]]],
  ['project', 'project', [{ project: 1 }, {}, { project: 2 }], [['project 2', 3], ['project 1', 1], ['project', 2]]],
  ['priority', 'priority', [{ priority: 4 }, {}, { priority: 1 }], [['priority 1', 3], ['priority 4', 1], ['priority 0', 2]]],
  ['area', 'area', [{ area: 'web' }, {}, { area: 'core' }], [['area core', 3], ['area web', 1], ['area', 2]]],
  ['a text field', 'own 1', [{ fields: { '1': 'undefined' } }, {}, { fields: { '1': 'a' } }], [['own 1 a', 3], ['own 1 undefined', 1], ['own 1', 2]]],
  ['parent', 'parent', [{ parent: 'TST-10' }, {}, { parent: 'TST-9' }], [['parent TST-9', 3], ['parent TST-10', 1], ['parent', 2]]],
  ['one group of labels', { labels: 'Kind' }, [{ labels: [2, 3] }, { labels: [3] }, { labels: [1, 2] }], [['labels 1', 3], ['labels 2', 1], ['labels', 2]]],
  ['any label', { labels: null }, [{ labels: [2] }, {}, { labels: [3] }], [['labels 2', 1], ['labels 3', 3], ['labels', 2]]],
  ['nothing', 'nothing', [{}, {}, {}], [['nothing', 1, 2, 3]]],
])('grouped by %s, with those that have none at the end', (_, groupBy, rows, groups) => {
  const made = rows.map((more, i) => row(i + 1, more))
  expect(shape(arrange(made, view({ groupBy }), today, known))).toEqual(groups)
})

test('nothing there is no group, but the columns of a board stay', () => {
  expect(arrange([], view({ groupBy: 'nothing' }), today, known)).toEqual([])
  expect(arrange([], view(), today, known)).toEqual([])
  expect(arrange([], view({ layout: 'board' }), today, known)).toHaveLength(5)
})

// ---------- Order ----------

test.each<[View['sortBy'], number[]]>([
  ['hand', [3, 1, 2, 4]],
  ['priority', [2, 3, 1, 4]],
  ['updated', [4, 1, 3, 2]],
  ['created', [2, 4, 3, 1]],
  ['due', [4, 1, 3, 2]],
  ['title', [2, 3, 1, 4]],
])('sorted by %s', (sortBy, order) => {
  const rows = [
    row(1, { order: 2, priority: 3, updated_at: 30, created_at: 1, due_on: '2027-01-05', title: 'Step 10' }),
    row(2, { order: 3, priority: 1, updated_at: 10, created_at: 4, title: 'a small one' }),
    row(3, { order: 1, priority: 2, updated_at: 20, created_at: 2, due_on: '2027-02-01', title: 'Step 9' }),
    row(4, { order: 4, priority: 0, updated_at: 40, created_at: 3, due_on: '2026-12-01', title: 'Zebra' }),
  ]
  expect(ids(arrange(rows, view({ groupBy: 'nothing', sortBy }), today, known))).toEqual(order)
})

test('sorted by hand, a group that has several statuses goes by the status first', () => {
  const rows = [row(1, { order: 1 }), row(2, { status: 4, order: 9 })]
  expect(ids(arrange(rows, view({ groupBy: 'nothing' }), today, known))).toEqual([2, 1])
  expect(ids(arrange(rows, view({ groupBy: 'nothing', layout: 'board' }), today, known))).toEqual([1, 2])
})

test('what is the same goes by hand, and then by its number', () => {
  const rows = [row(1, { priority: 2, order: 3 }), row(2, { priority: 2, order: 1 }), row(3, { priority: 2, order: 3 })]
  expect(ids(arrange(rows, view({ sortBy: 'priority' }), today, known))).toEqual([2, 1, 3])
})

test('the same rows always give the same order, however they come', () => {
  const same = { order: 1, updated_at: 5, created_at: 5, title: 'The same' }
  const rows = [
    row(10, same), row(9, same), row(100, same), { ...row(2, same), id: 'ABC-2', team: 'ABC' }, row(11, { ...same, priority: 2 }),
  ]
  const turned = [...rows].reverse()
  for (const sortBy of ['hand', 'priority', 'updated', 'created', 'due', 'title'] as const) {
    for (const groupBy of ['status', 'nothing', 'priority'] as const) {
      const how = view({ sortBy, groupBy })
      expect(arrange(turned, how, today, known)).toEqual(arrange(rows, how, today, known))
    }
  }
  const [first] = arrange(rows, view(), today, known)
  expect(first?.rows.map(({ id }) => id)).toEqual(['ABC-2', 'TST-9', 'TST-10', 'TST-11', 'TST-100'])
})

test('it changes nothing that it is given, and knows its way without the names', () => {
  const rows = Object.freeze([row(2), row(1)]) as IssueRow[]
  const [group] = arrange(rows, view(), today)
  expect(group?.id).toBe('status 3')
  expect(ids(group ? [group] : [])).toEqual([1, 2])
})
