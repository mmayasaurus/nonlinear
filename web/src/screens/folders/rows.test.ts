import { expect, test } from 'vitest'
import type { CellChange } from './made-of.ts'
import { afterSaving, bringBackChanges, isSame, linesOf, placed, placeOf, rowAt, unsaved, writtenIn, type Rows } from './rows.ts'

const rows: Rows = [['a', '1'], ['b', '2'], ['a', '1'], ['c', '3']]
const change = (id: number, row: number, column: number, to: string, of = rows): CellChange => ({ id, row: rowAt(of, row), column, to })

test('a row is found by what is in it, wherever it stands', () => {
  expect(placeOf([['new', '0'], ...rows], rowAt(rows, 1))).toBe(2)
  expect(placeOf([...rows].reverse(), rowAt(rows, 3))).toBe(0)
  // Of two that are alike, the same one of them.
  expect([0, 2].map((row) => placeOf([['new', '0'], ...rows], rowAt(rows, row)))).toEqual([1, 3])
})

test('a row that is gone or was changed is none, and neither is one of which there are more or fewer now', () => {
  expect(placeOf(rows.filter(([name]) => name !== 'b'), rowAt(rows, 1))).toBeNull()
  expect(placeOf([['a', '1'], ['b', '!'], ['a', '1'], ['c', '3']], rowAt(rows, 1))).toBeNull()
  expect(placeOf(rows.slice(1), rowAt(rows, 2))).toBeNull()
  expect(placeOf([...rows, ['a', '1']], rowAt(rows, 0))).toBeNull()
})

test('only what the file doesn’t have is to be saved, with the numbers of now', () => {
  const changes = [change(1, 1, 1, '9'), change(2, 3, 1, '8'), change(3, 3, 1, '3'), change(4, 0, 0, 'z')]
  expect(unsaved([['new', '0'], ...rows], changes)).toEqual([{ row: 2, column: 1, to: '9' }, { row: 1, column: 0, to: 'z' }])
})

test('the last change of a cell counts', () => {
  expect(unsaved(rows, [change(1, 1, 1, '7'), change(2, 1, 1, '8')])).toEqual([{ row: 1, column: 1, to: '8' }])
  expect(unsaved(rows, [change(1, 1, 1, '7'), change(2, 1, 1, '2')])).toEqual([])
})

test('after saving, what was sent goes, and what was written meanwhile finds its row again', () => {
  const sent = [change(1, 1, 1, '9')]
  const now: Rows = [['new', '0'], ['a', '1'], ['b', '9'], ['a', '1'], ['c', '3']]
  const [left, ...others] = afterSaving([...sent, change(2, 1, 0, 'B')], sent, rows)
  expect(others).toEqual([])
  expect(left && placeOf(now, left.row)).toBe(2)
  // The same cell, written on since.
  expect(afterSaving([{ ...change(1, 1, 1, '99') }], sent, rows).map(({ to, row }) => [to, placeOf(now, row)])).toEqual([['99', 2]])
  // Somebody else changed that row at the same time: nobody guesses.
  const other: Rows = [['a', '1'], ['b', '9!'], ['a', '1'], ['c', '3']]
  expect(afterSaving([change(2, 1, 0, 'B')], sent, rows).map(({ row }) => placeOf(other, row))).toEqual([null])
})

test('a row saved to match another keeps its own place, and ambiguous duplicates wait above the table', () => {
  // Second row saved to match the first: edits typed meanwhile stay on row 1, never row 0.
  const pair: Rows = [['A', '1'], ['B', '2']]
  const toFirst = [change(1, 1, 0, 'A', pair), change(2, 1, 1, '1', pair)]
  const alike: Rows = [['A', '1'], ['A', '1']]
  const [kept] = afterSaving([...toFirst, change(3, 1, 1, '9', pair)], toFirst, pair)
  expect(kept && placeOf(alike, kept.row)).toBe(1)
  expect(unsaved(alike, kept ? [kept] : [])).toEqual([{ row: 1, column: 1, to: '9' }])

  // Two rows both saved to the same words: row 1 stays row 1, never reattached to row 0.
  const three: Rows = [['a', '1'], ['b', '2'], ['a', '1']]
  const both = [change(1, 0, 0, 'b', three), change(2, 0, 1, '9', three), change(3, 1, 1, '9', three)]
  const savedBoth: Rows = [['b', '9'], ['b', '9'], ['a', '1']]
  const [second] = afterSaving([...both, change(4, 1, 1, '8', three)], both, three)
  expect(second && placeOf(savedBoth, second.row)).toBe(1)

  // Another program also made an alike row meanwhile: it can't be known which is which, so it waits as lost.
  const onlyOne = [change(1, 1, 1, '9', three)]
  const withOther: Rows = [['b', '9'], ['b', '9'], ['a', '1']]
  const [ambiguous] = afterSaving([...onlyOne, change(2, 1, 1, '8', three)], onlyOne, three)
  expect(ambiguous && placeOf(withOther, ambiguous.row)).toBeNull()

  // Swapped/shifted words: row 0 saved as C and row 1 saved as A, pending edit on row 0 stays on row 0.
  const swapped = [change(1, 0, 0, 'C', pair), change(2, 0, 1, '3', pair), change(3, 1, 0, 'A', pair), change(4, 1, 1, '1', pair)]
  const afterSwap: Rows = [['C', '3'], ['A', '1']]
  const [stillFirst] = afterSaving([...swapped, change(5, 0, 1, '9', pair)], swapped, pair)
  expect(stillFirst && placeOf(afterSwap, stillFirst.row)).toBe(0)

  // Row 0 saved to match untouched row 1: pending edit on row 1 stays on row 1.
  const reversed: Rows = [['B', '2'], ['A', '1']]
  const firstToSecond = [change(1, 0, 0, 'A', reversed), change(2, 0, 1, '1', reversed)]
  const [untouched] = afterSaving([...firstToSecond, change(3, 1, 1, '9', reversed)], firstToSecond, reversed)
  expect(untouched && placeOf(alike, untouched.row)).toBe(1)
})

test('bringing back thrown-away changes never overwrites newer edits in the same cell', () => {
  const newer = change(2, 1, 1, '55')
  const older = change(1, 1, 1, '99')
  const other = change(3, 1, 0, 'B')
  const merged = bringBackChanges([newer], [older, other], rows)
  expect(unsaved(rows, merged)).toEqual([{ row: 1, column: 1, to: '55' }, { row: 1, column: 0, to: 'B' }])
  expect(placed(rows, merged).lost.map(({ to, onlyCopy }) => [to, onlyCopy])).toEqual([['99', true]])
  // Saving the newer change leaves the copy-only old words above the table.
  const remaining = afterSaving(merged, [newer, other], rows)
  expect(placed([['a', '1'], ['B', '55'], ['a', '1'], ['c', '3']], remaining).lost.map(({ to }) => to)).toEqual(['99'])
  // Same id after remount still gets a distinct id.
  const sameId = bringBackChanges([change(1, 1, 1, '55')], [change(1, 1, 1, '99')], rows)
  expect(new Set(sameId.map(({ id }) => id)).size).toBe(2)
  // A larger id retained from `back` (3) must not collide with a later reassigned id (2).
  const ordered = bringBackChanges([change(2, 1, 1, '55')], [change(3, 0, 0, 'A'), change(2, 1, 0, 'B')], rows)
  expect(new Set(ordered.map(({ id }) => id)).size).toBe(3)
  const reversedIds = bringBackChanges([change(2, 1, 1, '55')], [change(2, 1, 0, 'B'), change(3, 0, 0, 'A')], rows)
  expect(new Set(reversedIds.map(({ id }) => id)).size).toBe(3)
  // While the file is gone (no rows), bringing back an older change for the same cell keeps both without overwriting.
  const whileGone = bringBackChanges([change(2, 1, 1, '55')], [change(1, 1, 1, '99')], undefined)
  expect(whileGone.map(({ to, onlyCopy }) => [to, onlyCopy])).toEqual([['55', undefined], ['99', true]])
  // While the table is open but that row is absent, bringing back an older change still marks it copy-only so newer words win when the row returns.
  const withoutB: Rows = rows.filter(([name]) => name !== 'b')
  const whileRowAbsent = bringBackChanges([newer], [older], withoutB)
  expect(whileRowAbsent.map(({ to, onlyCopy }) => [to, onlyCopy])).toEqual([['55', undefined], ['99', true]])
  expect(unsaved(rows, whileRowAbsent)).toEqual([{ row: 1, column: 1, to: '55' }])
  expect(placed(rows, whileRowAbsent).lost.map(({ to, onlyCopy }) => [to, onlyCopy])).toEqual([['99', true]])
})

test('differently shaped rows never share a key, even when empty or containing null signs', () => {
  const odd: Rows = [[], [''], ['a\u0000b'], ['a', 'b'], ['a","b']]
  for (let i = 0; i < odd.length; i++) {
    expect(rowAt(odd, i)).toEqual({ cells: odd[i], nth: 0, of: 1 })
  }
  // Removing [] does not make [''] ambiguous or lost.
  expect(placeOf(odd.slice(1), rowAt(odd, 1))).toBe(0)
  // Removing ['a\0b'] and adding a second ['a', 'b'] never attaches the change for ['a\0b'] onto ['a', 'b'].
  const replaced: Rows = [[], [''], ['a', 'b'], ['a', 'b'], ['a","b']]
  expect(placeOf(replaced, rowAt(odd, 2))).toBeNull()
  // Lines keep distinct identities for [] vs [''] and ['a\0b'] vs ['a', 'b'].
  const before = linesOf(odd)
  expect(linesOf([['a', 'b'], ['a\u0000b'], [''], []], before).ids).toEqual([3, 2, 1, 0])
  // Bringing back a change for ['a\0b'] never conflicts with a change for ['a', 'b'], nor [] with [''].
  const backNull = bringBackChanges([change(1, 3, 0, 'X', odd)], [change(2, 2, 0, 'Y', odd)], [])
  expect(backNull.map(({ to, onlyCopy }) => [to, onlyCopy])).toEqual([['X', undefined], ['Y', undefined]])
  const backEmpty = bringBackChanges([change(1, 1, 0, 'X', odd)], [change(2, 0, 0, 'Y', odd)], [])
  expect(backEmpty.map(({ to, onlyCopy }) => [to, onlyCopy])).toEqual([['X', undefined], ['Y', undefined]])
})

test('a line of the screen stays with its row, also with one that was changed where it stood', () => {
  const first = linesOf(rows)
  const second = linesOf([['new', '0'], ['a', '1'], ['b', '!'], ['a', '1'], ['c', '3']], first)
  expect(second.ids).toEqual([4, 0, 1, 2, 3])
  expect(linesOf([['a', '1'], ['b', '!'], ['c', '3']], second).ids).toEqual([0, 1, 3])
})

test('a row that was saved keeps its line, also if it is like another one now or was like one before', () => {
  const after = (was: Rows, now: Rows, changes: readonly CellChange[], own: { row: number; column: number } | null = null) =>
    linesOf(now, linesOf(was), writtenIn(was, changes, own)).ids
  const two: Rows = [['B', '2'], ['A', '1']]
  const toA = [change(1, 0, 0, 'A', two), change(2, 0, 1, '1', two)]
  expect(after(two, [['A', '1'], ['A', '1']], toA)).toEqual([0, 1])
  const alike: Rows = [['A', '1'], ['A', '1']]
  expect(after(alike, [['B', '1'], ['A', '1']], [change(1, 0, 0, 'B', alike)])).toEqual([0, 1])
  // Each has what the other one had.
  const swapped = [change(1, 0, 0, 'A', two), change(2, 0, 1, '1', two), change(3, 1, 0, 'B', two), change(4, 1, 1, '2', two)]
  expect(after(two, [['A', '1'], ['B', '2']], swapped)).toEqual([0, 1])
  // Somebody wrote on in a cell while it was being saved, or is still in it.
  expect(after(two, [['A', '2'], ['A', '1']], [change(1, 0, 0, 'AB', two)])).toEqual([0, 1])
  expect(after(two, [['A', '2'], ['A', '1']], [], { row: 0, column: 0 })).toEqual([0, 1])
})

test('a row that another program moved takes its line along, whatever is written in it', () => {
  const two: Rows = [['B'], ['A'], ['C']]
  const moved = (changes: readonly CellChange[], own: { row: number; column: number } | null = null) =>
    linesOf([['A'], ['B'], ['C']], linesOf(two), writtenIn(two, changes, own)).ids
  expect(moved([])).toEqual([1, 0, 2])
  expect(moved([change(1, 0, 0, 'x', two)])).toEqual([1, 0, 2])
  // One more above, and two that are alike.
  expect(linesOf([['new'], ['A'], ['A']], linesOf([['A'], ['A']]), writtenIn([['A'], ['A']], [change(1, 0, 0, 'x', [['A'], ['A']])], null)).ids).toEqual([2, 0, 1])
})

test('a change of a row that has one more cell now is another change', () => {
  const [short, long] = [change(1, 0, 1, '9', [['a', '1']]), change(1, 0, 1, '9', [['a', '1', 'new']])]
  expect([isSame(short, { ...short }), isSame(short, long), isSame(long, short), isSame(short, undefined)]).toEqual([true, false, false, false])
})
