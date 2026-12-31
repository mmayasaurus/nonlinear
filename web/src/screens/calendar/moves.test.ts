import { expect, test } from 'vitest'
import { madeUp } from '../../gallery/made-up.ts'
import type { Edit } from '../../wire/Edit.ts'
import { changedMeanwhile, moveSaid, toDay, type PlannedRow } from './moves.ts'

const [like] = madeUp
if (!like) throw new Error('There is no made-up issue.')
const issue = (id: string, due_on: string | null, more: Partial<PlannedRow> = {}): PlannedRow => ({ ...like, id, due_on, status_kind: 'todo', finished_at: null, ...more })
const said = (edits: readonly Edit[]) =>
  edits.map(({ what, changes }) => `${'issue' in what ? what.issue : '?'}: ${changes.map(({ field, from, to }) => `${field} ${JSON.stringify(from)} > ${JSON.stringify(to)}`).join(', ')}`)

test('one issue goes to a day, and its date can be taken away', () => {
  const one = issue('TST-1', '2026-12-28')
  expect(said(toDay([one], one, '2027-01-02').edits)).toEqual(['TST-1: due_on "2026-12-28" > "2027-01-02"'])
  expect(said(toDay([one], one, null).edits)).toEqual(['TST-1: due_on "2026-12-28" > null'])
  expect(toDay([one], one, '2026-12-28').edits).toEqual([])
})

test('twelve move by the same number of days, over the end of the year too', () => {
  const rows = Array.from({ length: 12 }, (_, i) => issue(`TST-${String(i + 1)}`, `2026-12-${String(20 + i)}`))
  const held = rows[3]
  if (!held) throw new Error('It has twelve.')
  const { edits, out } = toDay(rows, held, '2026-12-27')
  expect(edits.map(({ changes }) => changes[0]?.to)).toEqual([
    '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04',
  ])
  expect(out).toEqual([])
})

test('one with a date is held: those without one stay out, and are named', () => {
  const [held, none] = [issue('TST-1', '2026-12-28'), issue('TST-2', null)]
  const move = toDay([held, none], held, '2026-12-30')
  expect(said(move.edits)).toEqual(['TST-1: due_on "2026-12-28" > "2026-12-30"'])
  expect(move.out).toEqual(['TST-2'])
  expect(moveSaid(move, '2026-12-26')).toBe('TST-1 is due Wednesday, December 30 now. TST-2 has no date, so it stayed as it was.')
})

test('one without a date is held: all without one get that day, and the others stay', () => {
  const [held, none, has] = [issue('TST-1', null), issue('TST-2', null), issue('TST-3', '2026-12-29')]
  const move = toDay([held, none, has], held, '2027-01-02')
  expect(said(move.edits)).toEqual(['TST-1: due_on null > "2027-01-02"', 'TST-2: due_on null > "2027-01-02"'])
  expect(move.out).toEqual(['TST-3'])
  expect(moveSaid(move, '2026-12-26')).toBe('2 issues are due Saturday, January 2 now. TST-3 has a date already, so it stayed as it was.')
})

test('taking the dates away leaves alone what has none', () => {
  const [held, none] = [issue('TST-1', '2026-12-28'), issue('TST-2', null)]
  const move = toDay([held, none], held, null)
  expect(said(move.edits)).toEqual(['TST-1: due_on "2026-12-28" > null'])
  expect(move.out).toEqual([])
  expect(moveSaid(move, '2026-12-26')).toBe('TST-1 has no due date now.')
})

test('a day before the start is found, and the start can come along', () => {
  const planned = issue('TST-1', '2027-01-05', { starts_on: '2027-01-02' })
  const other = issue('TST-2', '2027-01-06', { starts_on: '2026-12-20' })
  const move = toDay([planned, other], planned, '2026-12-30')
  expect(move.early.map(({ row }) => row.id)).toEqual(['TST-1'])
  // The start goes first, so that it is never after the end.
  expect(said(move.withStarts)).toEqual(['TST-1: starts_on "2027-01-02" > "2026-12-27", due_on "2027-01-05" > "2026-12-30"', 'TST-2: due_on "2027-01-06" > "2026-12-31"'])
  expect(said(move.withoutStarts)).toEqual(['TST-1: starts_on "2027-01-02" > null, due_on "2027-01-05" > "2026-12-30"', 'TST-2: due_on "2027-01-06" > "2026-12-31"'])
  // On its start it is in time.
  expect(toDay([planned], planned, '2027-01-02').early).toEqual([])
  const none = issue('TST-3', null, { starts_on: '2027-01-02' })
  expect(said(toDay([none], none, '2026-12-30').withStarts)).toEqual(['TST-3: starts_on "2027-01-02" > "2026-12-30", due_on null > "2026-12-30"'])
})

test('if nothing moves, it says so, and names what stayed out', () => {
  const [held, none] = [issue('TST-1', '2026-12-28'), issue('TST-2', null)]
  expect(moveSaid(toDay([held, none], held, '2026-12-28'), '2026-12-26')).toBe('Nothing was moved. TST-2 has no date, so it stayed as it was.')
  expect(moveSaid(toDay([held], held, '2026-12-28'), '2026-12-26')).toBe('Nothing was moved.')
})

test('what others did meanwhile is named, and then nothing moves', () => {
  const [a, b] = [issue('TST-1', '2026-12-28'), issue('TST-2', '2026-12-29')]
  expect(changedMeanwhile([a, b], [b, a])).toBeNull()
  // What has nothing to do with its days doesn't matter.
  expect(changedMeanwhile([a], [{ ...a, title: 'Another title', updated_at: 5 }])).toBeNull()
  expect(changedMeanwhile([a, b], [{ ...a, status_kind: 'done' }, b])).toBe('TST-1 was finished meanwhile, so nothing was moved.')
  expect(changedMeanwhile([a, b], [{ ...a, status_kind: 'done' }, { ...b, status_kind: 'canceled' }])).toBe('TST-1 and TST-2 were finished meanwhile, so nothing was moved.')
  expect(changedMeanwhile([a, b], [b])).toBe('TST-1 isn’t here any more, so nothing was moved.')
  expect(changedMeanwhile([a, b], [a, { ...b, due_on: '2026-12-31' }])).toBe('Somebody else changed the dates of TST-2 meanwhile, so nothing was moved.')
  expect(changedMeanwhile([a], [{ ...a, starts_on: '2026-12-20' }])).toBe('Somebody else changed the dates of TST-1 meanwhile, so nothing was moved.')
  // One that was finished before can be moved.
  const done = { ...a, status_kind: 'done' }
  expect(changedMeanwhile([done], [done])).toBeNull()
  // One that left the view or the selection stays where it is, and is named.
  expect(changedMeanwhile([a, b], [a, b], { inView: new Set(['TST-1']) })).toBe('TST-2 isn’t in sight any more, so nothing was moved.')
  expect(changedMeanwhile([a, b], [a, b], { inView: new Set() })).toBe('TST-1 and TST-2 aren’t in sight any more, so nothing was moved.')
  expect(changedMeanwhile([a, b], [a, b], { inView: new Set(['TST-1', 'TST-2']), chosen: new Set(['TST-1']) })).toBe('TST-2 isn’t chosen any more, so nothing was moved.')
  // Finishing an issue in a view that hides finished ones still says it was finished, not just out of sight.
  expect(changedMeanwhile([a, b], [{ ...a, status_kind: 'done' }, b], { inView: new Set(['TST-2']), chosen: new Set(['TST-2']) })).toBe('TST-1 was finished meanwhile, so nothing was moved.')
})
