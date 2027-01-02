import { expect, test } from 'vitest'
import { known, madeUp } from '../../gallery/made-up.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { asItWouldBe } from './as-it-would-be.ts'
import { allColumns, columnsShown, withColumn, withMoved, withoutWidth, withWidth, type Turned } from './columns.ts'
import { sorted, type TableChoice } from './order.ts'
import type { FieldKind, OwnField, OwnValue } from './own.ts'

const field = (id: number, kind: FieldKind, name = kind): OwnField => ({
  id, team: null, name, kind, agents_may_set: true, position: id,
  choices: kind.endsWith('_of') ? [{ id: 11, name: 'A lot', color: 'done', position: 0 }, { id: 12, name: 'Some', color: 'rev', position: 1 }, { id: 13, name: 'A little', color: null, position: 2 }] : [],
})
const kinds: FieldKind[] = ['text', 'number', 'date', 'yes_no', 'one_of', 'some_of', 'link']
const fields = kinds.map((kind, i) => field(i + 1, kind))
const row = (id: string, more: Partial<IssueRow> & { fields?: Record<string, OwnValue> } = {}): IssueRow => ({ ...(madeUp.find((one) => one.id === id) as IssueRow), ...more })
const column = (id: string) => {
  const its = allColumns(fields).find((all) => all.id === id)
  if (!its) throw new Error(`There is no column ${id}.`)
  return its
}
const change = (id: string) => column(id).change
const plain = (id: string) => {
  const its = change(id)
  if (!its || its.as === 'one' || its.as === 'some') throw new Error(`${id} has no plain value.`)
  return its
}
const one = (id: string) => {
  const its = change(id)
  if (its?.as !== 'one') throw new Error(`${id} isn't one of a few.`)
  return its
}
const some = (id: string) => {
  const its = change(id)
  if (its?.as !== 'some') throw new Error(`${id} isn't several.`)
  return its
}
const turned = (all: Record<string, boolean>): Turned => new Map(Object.entries(all))
const changesOf = (edits: { changes: unknown[] }[]) => edits.map(({ changes }) => changes)

test('every column has an ID and a name of its own, and so many can show at once', () => {
  const all = allColumns(fields)
  expect(new Set(all.map(({ id }) => id)).size).toBe(all.length)
  expect(all.length).toBeGreaterThanOrEqual(24)
  expect(all.every(({ name }) => name !== '')).toBe(true)
})

test('what an issue has already isn’t sent', () => {
  const [a, b] = [row('TST-14'), row('TST-15')]
  const priority = one('priority')
  const urgent = priority.choices([a, b], known, []).find(({ id }) => id === '1')
  if (!urgent) throw new Error('There is no urgent.')
  expect(priority.edits([a, b], urgent, known)).toEqual([{ what: { issue: 'TST-15' }, changes: [{ field: 'priority', from: 2, to: 1 }] }])
  expect(plain('title').edits([a], a.title)).toEqual([])
})

test('labels that were ticked and unticked are one change, and of a group only one stays', () => {
  const its = some('labels')
  // Bug and Idea are one group. TST-14 has Bug and Database.
  expect(changesOf(its.edits([row('TST-14')], turned({ 2: true, 4: false }), known)))
    .toEqual([[{ field: 'labels', from: { add: [1, 4], remove: [] }, to: { add: [2], remove: [1, 4] } }]])
  expect(its.edits([row('TST-14')], turned({ 1: true, 3: false }), known)).toEqual([])
})

test('a field of the owner’s own says only its own number, and an empty one is null', () => {
  const its = row('TST-14', { fields: { 2: 4 } })
  expect(changesOf(plain('own 2').edits([its], 6))).toEqual([[{ field: 'own', from: { 2: 4 }, to: { 2: 6 } }]])
  expect(changesOf(plain('own 3').edits([its], '2026-12-30'))).toEqual([[{ field: 'own', from: { 3: null }, to: { 3: '2026-12-30' } }]])
  expect(changesOf(some('own 6').edits([its], turned({ 12: true }), known))).toEqual([[{ field: 'own', from: { 6: { add: [], remove: [] } }, to: { 6: { add: [12], remove: [] } } }]])
})

test('0 is a number, and nothing isn’t', () => {
  const sum = column('own 2').sum
  expect(sum?.(row('TST-14', { fields: { 2: 0 } }))).toBe(0)
  expect(sum?.(row('TST-14'))).toBeNull()
})

test('a box that nobody ticked is the same as "no", and isn’t sent as that', () => {
  const its = plain('own 4')
  expect(its.value(row('TST-14'))).toBe(false)
  expect(its.edits([row('TST-14')], false)).toEqual([])
  expect(changesOf(its.edits([row('TST-14')], true))).toEqual([[{ field: 'own', from: { 4: null }, to: { 4: true } }]])
})

test('choices are sorted by their own order, the best first, and issues without one are last', () => {
  const rows = [row('TST-14', { fields: { 5: 13 } }), row('TST-15'), row('TST-34', { fields: { 5: 11 } })]
  const ids = (isDown: boolean) => sorted([{ id: 'all', of: { by: 'nothing' }, rows }], column('own 5').compare(known), isDown)[0]?.rows.map(({ id }) => id)
  expect(ids(false)).toEqual(['TST-34', 'TST-14', 'TST-15'])
  expect(ids(true)).toEqual(['TST-14', 'TST-34', 'TST-15'])
})

test('no priority is after low', () => {
  const rows = [row('TST-14', { priority: 0 }), row('TST-15', { priority: 4 }), row('TST-34', { priority: 1 })]
  expect(sorted([{ id: 'all', of: { by: 'nothing' }, rows }], column('priority').compare(known), false)[0]?.rows.map(({ priority }) => priority)).toEqual([1, 4, 0])
})

const shows = (table: TableChoice, isNarrow = false, all = fields) => columnsShown(table, all, isNarrow).map(({ id }) => id)

test('the ID and the title are the first ones, and a small window has no room for the ID', () => {
  // The title can't be hidden, and a field that is in the trash isn't shown.
  const table = { columns: ['due', 'title', 'own 2', 'id', 'own 99'], hidden: kinds.map((_, i) => `own ${String(i + 1)}`) }
  expect(shows(table)).toEqual(['id', 'title', 'due', 'own 2'])
  expect(shows(table, true)).toEqual(['title', 'due', 'own 2'])
})

test('a small window usually has fewer: no status, and no box to tick', () => {
  expect(shows({})).toEqual(['id', 'title', 'status', 'who', 'due', 'own 1', 'own 2', 'own 3', 'own 4', 'own 5', 'own 6', 'own 7'])
  expect(shows({}, true)).toEqual(['title', 'who', 'due', 'own 1', 'own 2', 'own 3', 'own 5', 'own 6', 'own 7'])
})

test('a width changes a width, and nothing about which columns show', () => {
  const table = withWidth({ hidden: ['own 1'] }, 'due', 140)
  expect(table).toEqual({ hidden: ['own 1'], widths: { due: 140 } })
  expect(withoutWidth(table, 'due')).toEqual({ hidden: ['own 1'] })
  expect(shows(withWidth({}, 'due', 140), true)).toEqual(shows({}, true))
  expect(shows(withWidth({}, 'due', 140))).toEqual(shows({}))
  expect(columnsShown(withWidth(withWidth({}, 'due', 140), 'who', 90), fields, false).flatMap(({ id, chosen }) => (chosen === undefined ? [] : `${id} ${String(chosen)}`))).toEqual(['who 90', 'due 140'])
})

test('columns are shown where they belong, hidden and moved', () => {
  const start = { columns: ['status', 'due'], hidden: ['own 1', 'own 2'], widths: { due: 140 } }
  const two = fields.slice(0, 2)
  const ids = (table: TableChoice) => shows(table, false, two).slice(2)
  expect(ids(withColumn(start, 'who', true, two))).toEqual(['status', 'who', 'due'])
  expect(ids(withColumn(start, 'own 2', true, two))).toEqual(['status', 'due', 'own 2'])
  expect(ids(withColumn(start, 'due', false, two))).toEqual(['status'])
  expect(ids(withMoved(start, 'due', 'status', 'before', two))).toEqual(['due', 'status'])
  expect(ids(withMoved(start, 'status', 'due', 'after', two))).toEqual(['due', 'status'])
  expect(ids(withMoved(start, 'status', 'status', 'after', two))).toEqual(['status', 'due'])
  // A goal that isn't shown changes nothing.
  const three = { columns: ['status', 'who', 'due'], hidden: ['own 1', 'own 2'] }
  expect(withMoved(three, 'status', 'priority', 'before', two)).toBe(three)
  expect(withMoved(three, 'due', 'priority', 'after', two)).toBe(three)
  expect(withMoved(three, 'who', 'title', 'before', two)).toBe(three)
  // Nobody asked for another width.
  expect(withMoved(start, 'due', 'status', 'before', two).widths).toEqual({ due: 140 })
})

test('what a small window leaves out by itself is never saved as hidden', () => {
  // Showing a column keeps status and own yes_no (own 4) in what is kept.
  const withPriority = withColumn({}, 'priority', true, fields)
  expect(withPriority).toEqual({ columns: ['status', 'who', 'due', 'priority', 'own 1', 'own 2', 'own 3', 'own 4', 'own 5', 'own 6', 'own 7'], hidden: [] })
  // Showing status doesn't put own yes_no into hidden either.
  const withStatus = withColumn({}, 'status', true, fields)
  expect(withStatus).toEqual({ columns: ['status', 'who', 'due', 'own 1', 'own 2', 'own 3', 'own 4', 'own 5', 'own 6', 'own 7'], hidden: [] })
  // Hiding one column removes only that one.
  const withoutDue = withColumn({}, 'due', false, fields)
  expect(withoutDue).toEqual({ columns: ['status', 'who', 'own 1', 'own 2', 'own 3', 'own 4', 'own 5', 'own 6', 'own 7'], hidden: [] })
  // Moving one column changes only its place.
  const moved = withMoved({}, 'own 2', 'due', 'before', fields)
  expect(moved).toEqual({ columns: ['status', 'who', 'own 2', 'due', 'own 1', 'own 3', 'own 4', 'own 5', 'own 6', 'own 7'], hidden: [] })
  // Widening the window keeps what the small window had left out.
  expect(shows(withPriority, false)).toContain('status')
  expect(shows(withPriority, false)).toContain('own 4')
  expect(shows(moved, false)).toContain('status')
  expect(shows(moved, false)).toContain('own 4')
})

test('a field that is made later shows, whatever was done with the columns before', () => {
  const [first, second, third] = fields
  if (!first || !second || !third) throw new Error('There are no fields.')
  const before = [first, second]
  const hidden = withColumn({}, 'own 1', false, before)
  expect(shows(hidden, false, before)).toEqual(['id', 'title', 'status', 'who', 'due', 'own 2'])
  // The one that somebody took out stays out.
  expect(shows(hidden, false, [...before, third])).toEqual(['id', 'title', 'status', 'who', 'due', 'own 2', 'own 3'])
})

test('a cell that is asked about shows what it would say', () => {
  const its = row('TST-14', { fields: { 1: 'as it was', 2: 4, 6: [11] } })
  const with_ = (all: Edit[]) => asItWouldBe(its, all, known)
  expect(with_(plain('own 2').edits([its], 9))).toEqual({ ...its, fields: { 1: 'as it was', 2: 9, 6: [11] } })
  expect(with_(plain('own 2').edits([its], null))).toEqual({ ...its, fields: { 1: 'as it was', 6: [11] } })
  expect(with_(some('own 6').edits([its], turned({ 11: false, 12: true }), known))).toMatchObject({ fields: { 6: [12] } })
  expect(with_(plain('due').edits([its], '2026-12-31')).due_on).toBe('2026-12-31')
  expect(with_(some('labels').edits([its], turned({ 2: true }), known)).labels).toContain(2)
  // What is for another issue changes nothing here.
  expect(with_(plain('own 2').edits([row('TST-15')], 9))).toEqual(its)
})

test('an issue with no fields yet shows its first value while the question is open', () => {
  const its = row('TST-14')
  expect(asItWouldBe(its, plain('own 2').edits([its], 9), known)).toMatchObject({ fields: { 2: 9 } })
  expect(asItWouldBe(its, plain('title').edits([its], 'New title'), known)).not.toHaveProperty('fields')
})

test('only remaining choices count when sorting, and no remaining choice comes last either way', () => {
  const gone = row('TST-14', { fields: { 6: [99] } })
  const mixed = row('TST-15', { fields: { 6: [99, 12, 11] } })
  const some = row('TST-34', { fields: { 6: [12] } })
  const compare = column('own 6').compare(known)
  const groups = [{ id: 'all', of: { by: 'nothing' as const }, rows: [gone, mixed, some] }]
  expect(compare.isEmpty(gone)).toBe(true)
  expect(compare.of(gone, gone)).toBe(0)
  expect(sorted(groups, compare, true)[0]?.rows).toEqual([some, mixed, gone])
  expect(sorted(groups, compare, false)[0]?.rows).toEqual([mixed, some, gone])
})

test('an estimate offers what the team of the issue counts in, and nothing for several teams', () => {
  const estimate = one('estimate')
  const scale = { longer: false, zero: false, split_above: null }
  const teams = [['TST', 'fibonacci'], ['OTH', 'doubling'], ['HID', 'off']].map(([prefix, its]) => ({ ...known.teams[0], prefix, estimates: { ...scale, scale: its } })) as typeof known.teams
  const its = { ...known, teams }
  const [mine, other, hidden] = [row('TST-14', { estimate: 7 }), row('TST-21', { team: 'OTH', estimate: 16 }), row('TST-21', { team: 'HID' })]
  expect(estimate.choices([mine], its, [mine, other]).map(({ name }) => name)).toEqual(['1', '2', '3', '5', '8', 'No estimate'])
  expect(estimate.off?.([mine], its)).toBeUndefined()
  expect(estimate.off?.([mine, other], its)).toBe('Select issues from one team to change their estimates.')
  expect(estimate.off?.([hidden], its)).toBe('This team doesn’t use estimates. Choose a scale in its settings.')
})

test('a cell offers every usual type, also if no issue has one yet, and what the rules of the team name', () => {
  const its = row('TST-9', { type: 'docs' })
  const teams = known.teams.map((team) => ({ ...team, proof_rules: { '*': 'agent', spike: 'owner' } }))
  expect(one('type').choices([its], { ...known, teams }, [its]).map(({ name }) => name)).toEqual(['Bug', 'Feature', 'Chore', 'Docs', 'Spike', 'No type'])
  // What only another team has is no choice here.
  expect(one('type').choices([its], known, [its, row('OTH-1', { team: 'OTH', type: 'story' })]).map(({ name }) => name)).not.toContain('Story')
  const [chore] = one('type').choices([its], known, [its]).filter(({ id }) => id === 'chore')
  expect(chore && changesOf(one('type').edits([its], chore, known))).toEqual([[{ field: 'type', from: 'docs', to: 'chore' }]])
})
