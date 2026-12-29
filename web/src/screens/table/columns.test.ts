import { expect, test } from 'vitest'
import { known, madeUp } from '../../gallery/made-up.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { allColumns, columnsShown, withColumn, withMoved, withWidth, type Turned } from './columns.ts'
import { sorted } from './order.ts'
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

test('the ID and the title are the first ones, however they were kept', () => {
  const ids = (chosen: { id: string }[]) => columnsShown(chosen, fields, false).map(({ id }) => id)
  expect(ids([{ id: 'due' }, { id: 'title' }, { id: 'own 2' }, { id: 'id' }])).toEqual(['id', 'title', 'due', 'own 2'])
  // The title can't be hidden, and a field that is in the trash isn't shown.
  expect(ids([{ id: 'due' }, { id: 'own 99' }])).toEqual(['title', 'due'])
})

test('columns are shown where they belong, hidden, moved and made wider', () => {
  const start = [{ id: 'id' }, { id: 'title' }, { id: 'status', width: 200 }, { id: 'due' }]
  const shown = columnsShown(start, fields, false)
  expect(withColumn(shown, 'who', true, fields)).toEqual([{ id: 'id' }, { id: 'title' }, { id: 'status', width: 200 }, { id: 'who' }, { id: 'due' }])
  expect(withColumn(shown, 'due', false, fields)).toEqual([{ id: 'id' }, { id: 'title' }, { id: 'status', width: 200 }])
  expect(withWidth(shown, 'due', 140)).toEqual([...start.slice(0, 3), { id: 'due', width: 140 }])
  expect(withMoved(shown, 'due', -1)).toEqual([start[0], start[1], start[3], start[2]])
  // Not past the title, not past the end, and the title itself doesn't move.
  expect(withMoved(shown, 'status', -5)).toEqual(start)
  expect(withMoved(shown, 'status', 9)).toEqual([start[0], start[1], start[3], start[2]])
  expect(withMoved(shown, 'title', 1)).toEqual(start)
})
