import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { Group } from './arrange.ts'
import { IssueBoard, isColumnOpen, onlyOpen } from './board.tsx'
import { ClaimQuestion } from './claim-question.tsx'
import { nothingKnown } from './view.ts'

const card = (id: string): IssueRow => ({
  id, team: 'TST', title: id, status: 3, status_kind: 'todo', priority: 0, type: null, area: null, project: null, parent: null,
  labels: [], owners: [], claim: null, flags: [], done_means: [0, 0], children: [0, 0], files: 0, pulls: [], pulls_in_all: 0,
  comments: 0, starts_on: null, began_at: null, blocked_by: [], due_on: null, order: 1, outside: false, created_by: 'owner', created_at: 0, status_since: 0, updated_at: 0, finished_at: null,
})

const status = (kind: string, name: string, count = 0): Group => ({
  id: `status ${kind} ${name.toLowerCase()}`,
  of: { by: 'status', kind, name, statuses: [1] },
  rows: Array.from({ length: count }, (_, i) => card(`TST-${String(i + 1)}`)),
})

const priority = (level: number, count = 0): Group => ({
  id: `priority ${String(level)}`,
  of: { by: 'priority', level },
  rows: Array.from({ length: count }, (_, i) => card(`TST-${String(i + 1)}`)),
})

const openIds = (groups: readonly Group[], open: Readonly<Record<string, boolean>> = {}, room: 'enough' | 'little' | 'least' = 'least') => {
  const only = room === 'least' ? onlyOpen(groups) : undefined
  return groups.filter((group) => isColumnOpen(group, open, room, only)).map(({ id }) => id)
}

test('in the least room, only the first column with what comes next opens when two teams have todo statuses', () => {
  const groups = [status('todo', 'To do', 2), status('todo', 'Next', 1), status('progress', 'In progress', 3), status('done', 'Done', 4)]
  expect(openIds(groups)).toEqual(['status todo to do'])
})

test('of two columns with what comes next, the one with cards opens, wherever it stands', () => {
  expect(openIds([status('todo', 'Next'), status('todo', 'To do', 2), status('progress', 'In progress', 3)])).toEqual(['status todo to do'])
  expect(openIds([status('progress', 'In progress', 3), status('todo', 'Next'), status('todo', 'To do')])).toEqual(['status todo next'])
})

test('in the least room, a board without a todo column opens the first column with cards, else the first', () => {
  const filtered = [status('progress', 'In progress', 0), status('review', 'In review', 2), status('done', 'Done', 1)]
  expect(openIds(filtered)).toEqual(['status review in review'])

  const allEmpty = [status('progress', 'In progress', 0), status('review', 'In review', 0)]
  expect(openIds(allEmpty)).toEqual(['status progress in progress'])
})

test('in the least room, boards grouped by something else open one column by the same rule', () => {
  const byPriority = [priority(1, 0), priority(2, 2), priority(3, 1)]
  expect(openIds(byPriority)).toEqual(['priority 2'])

  const emptyPriority = [priority(1, 0), priority(2, 0)]
  expect(openIds(emptyPriority)).toEqual(['priority 1'])
})

test('what somebody opened or folded by hand counts more than the default in the least room', () => {
  const groups = [status('todo', 'To do', 2), status('todo', 'Next', 1), status('progress', 'In progress', 3)]
  expect(openIds(groups, { 'status progress in progress': true })).toEqual(['status todo to do', 'status progress in progress'])
  expect(openIds(groups, { 'status todo to do': false })).toEqual([])
  expect(openIds(groups, { 'status todo to do': false, 'status todo next': true })).toEqual(['status todo next'])
})

test('in enough and little room, status folding stays as before and other groupings stay open', () => {
  const statuses = [status('todo', 'To do', 1), status('progress', 'In progress', 1), status('needs_check', 'Needs a check', 1), status('done', 'Done', 1)]
  expect(openIds(statuses, {}, 'enough')).toEqual(['status todo to do', 'status progress in progress', 'status needs_check needs a check'])
  expect(openIds(statuses, {}, 'little')).toEqual(['status todo to do', 'status progress in progress'])
  const byPriority = [priority(1, 1), priority(2, 1)]
  expect(openIds(byPriority, {}, 'enough')).toEqual(['priority 1', 'priority 2'])
  expect(openIds(byPriority, {}, 'little')).toEqual(['priority 1', 'priority 2'])
})

test('in the least room, IssueBoard determines the default open column once per render rather than scanning every group per column', () => {
  const count = 30
  const raw = Array.from({ length: count }, (_, i) => priority(i + 1, 0))
  let reads = 0
  const groups = new Proxy(raw, {
    get(target, prop, receiver) {
      if (typeof prop === 'string' && /^\d+$/.test(prop)) reads += 1
      return Reflect.get(target, prop, receiver) as unknown
    },
  })
  const nothing = () => undefined
  const board = createElement(IssueBoard, {
    groups,
    lit: [],
    room: 'least',
    open: {},
    onOpenColumns: nothing,
    focusOn: nothing,
    hidden: [],
    chosen: new Set<string>(),
    onChoose: nothing,
    onOpen: nothing,
    known: nothingKnown,
    today: '2026-12-29',
    show: [],
    onEdit: nothing,
  })
  renderToStaticMarkup(createElement(ClaimQuestion, { rows: [], shown: [], known: nothingKnown, onEdit: nothing, returnTo: nothing, children: board }))
  // Linear scans (once for the sole open column + filter + map) stay well below count * 10;
  // quadratic per-column scans read thousands of entries.
  expect(reads).toBeLessThan(count * 10)
})

test('an empty board keeps its status columns, puts the prompt card in To do, and explains the others', () => {
  const groups = [
    status('todo', 'To do', 0),
    status('progress', 'In progress', 0),
    status('review', 'In review', 0),
    status('needs_check', 'Needs a check', 0),
    status('done', 'Done', 0),
  ]
  const nothing = () => undefined
  const html = renderToStaticMarkup(createElement(ClaimQuestion, {
    rows: [], shown: [], known: nothingKnown, onEdit: nothing, returnTo: nothing,
    children: createElement(IssueBoard, {
      groups, lit: [], room: 'enough', open: {}, onOpenColumns: nothing, focusOn: nothing, hidden: [],
      emptyBoard: { onNew: nothing }, chosen: new Set<string>(), onChoose: nothing, onOpen: nothing,
      known: nothingKnown, today: '2026-12-29', show: [], onEdit: nothing,
    }),
  }))
  expect(html).toContain('Nothing here yet')
  expect(html).toContain('New issue')
  expect(html).toContain('<kbd>C</kbd>')
  expect(html).toContain('Claimed by you or an agent')
  expect(html).toContain('Its pull request is open.')
  expect(html).toContain('Work is finished and waiting for review.')
  expect(html).toContain('aria-expanded="false"')
})
