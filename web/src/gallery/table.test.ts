import { expect, test } from 'vitest'
import { toFlagged, toLabel, toOwner, toPriority, toStatus } from '../screens/issues/edits.ts'
import { ownEdit } from '../screens/table/own.ts'
import type { Edit } from '../wire/Edit.ts'
import { known } from './made-up.ts'
import { ownRows, type OwnRow } from './table-samples.ts'
import { undoRows, withOwn } from './table.tsx'

const apply = (rows: readonly OwnRow[], edits: readonly Edit[]) => rows.map((row) => withOwn(row, edits))
const find = (rows: readonly OwnRow[], id: string) => {
  const its = rows.find((row) => row.id === id)
  if (!its) throw new Error(`There is no row ${id}.`)
  return its
}

test('Undo puts back only what was changed and keeps what an agent changed meanwhile', () => {
  const before = ownRows.slice(0, 3) // TST-21, TST-14, TST-15
  const target = find(before, 'TST-14')
  const other = find(before, 'TST-15')
  // Owner edits own field 2 on TST-14 (6 -> 99).
  const mine = [ownEdit(target, { id: 2 }, 6, 99)]
  let now = apply(before, mine)
  // Meanwhile an agent changes TST-14's title and own field 1, and TST-15's priority.
  const agent: Edit[] = [
    { what: { issue: 'TST-14' }, changes: [{ field: 'title', from: target.title, to: 'Agent title' }] },
    ownEdit(target, { id: 1 }, 10, 11),
    ...toPriority([other], 4),
  ]
  now = apply(now, agent)

  const undone = undoRows(now, before, mine)
  expect(find(undone, 'TST-14').fields['2']).toBe(6)
  expect(find(undone, 'TST-14').fields['1']).toBe(11)
  expect(find(undone, 'TST-14').title).toBe('Agent title')
  expect(find(undone, 'TST-15').priority).toBe(4)
})

test('Undo on a multi-choice field, labels or owners keeps choices an agent added meanwhile', () => {
  const base = find(ownRows, 'TST-14') // labels [1, 4], owners ['owner', 'agent-a']
  const before: OwnRow[] = [{ ...base, fields: { ...base.fields, 7: [70] } }]
  // Owner swaps pick-one label (1 -> 2), adds owner agent-b, and adds choice 71 on own field 7.
  const mine = [
    ...toLabel(before, 2, true, known),
    ...toOwner(before, 'agent-b', true),
    ownEdit(before[0] as OwnRow, { id: 7 }, { add: [70], remove: [] }, { add: [71], remove: [] }),
  ]
  let now = apply(before, mine)
  // Agent adds label 3, adds owner agent-c, and adds choice 72 on own field 7.
  const agent = [
    ...toLabel(now, 3, true, known),
    ...toOwner(now, 'agent-c', true),
    ownEdit(now[0] as OwnRow, { id: 7 }, { add: [70, 71], remove: [] }, { add: [72], remove: [] }),
  ]
  now = apply(now, agent)

  const undone = undoRows(now, before, mine)
  expect(find(undone, 'TST-14').labels).toEqual([1, 4, 3])
  expect(find(undone, 'TST-14').owners).toEqual(['owner', 'agent-a', 'agent-c'])
  expect(find(undone, 'TST-14').fields['7']).toEqual([70, 72])
})

test('Undo on status or flagged restores only that field and keeps an agent’s other change', () => {
  const base = find(ownRows, 'TST-14')
  const before: OwnRow[] = [base]
  const mine = [...toStatus(before, [7], known), ...toFlagged(before, true)]
  let now = apply(before, mine)
  now = apply(now, [ownEdit(now[0] as OwnRow, { id: 2 }, 6, 42)])

  const undone = undoRows(now, before, mine)
  const restored = find(undone, 'TST-14')
  expect(restored.status).toBe(base.status)
  expect(restored.status_kind).toBe(base.status_kind)
  expect(restored.finished_at).toBe(base.finished_at)
  expect(restored.flags).toEqual(base.flags)
  expect(restored.fields['2']).toBe(42)
})

test('without an agent in between, Undo puts the row back identically', () => {
  const base = find(ownRows, 'TST-14')
  const before: OwnRow[] = [base]
  const cases: Edit[][] = [
    toPriority(before, 2),
    toStatus(before, [5], known),
    toLabel(before, 2, true, known),
    toOwner(before, 'agent-b', true),
    toFlagged(before, true),
    [ownEdit(base, { id: 1 }, 10, 11)],
    [ownEdit(base, { id: 4 }, null, 'A note')],
    [ownEdit(base, { id: 7 }, { add: [], remove: [] }, { add: [71], remove: [] })],
  ]
  for (const edits of cases) {
    const undone = undoRows(apply(before, edits), before, edits)
    expect(JSON.stringify(undone)).toBe(JSON.stringify(before))
  }
})
