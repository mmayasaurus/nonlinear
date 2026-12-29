import { expect, test } from 'vitest'
import type { CellChange } from './made-of.ts'
import { afterSaving, linesOf, placeOf, rowAt, unsaved, type Rows } from './rows.ts'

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
  const [left, ...others] = afterSaving([...sent, change(2, 1, 0, 'B')], sent, rows, now)
  expect(others).toEqual([])
  expect(left && placeOf(now, left.row)).toBe(2)
  // The same cell, written on since.
  expect(afterSaving([{ ...change(1, 1, 1, '99') }], sent, rows, now).map(({ to, row }) => [to, placeOf(now, row)])).toEqual([['99', 2]])
  // Somebody else changed that row at the same time: nobody guesses.
  const other: Rows = [['a', '1'], ['b', '9!'], ['a', '1'], ['c', '3']]
  expect(afterSaving([change(2, 1, 0, 'B')], sent, rows, other).map(({ row }) => placeOf(other, row))).toEqual([null])
})

test('a line of the screen stays with its row, also with one that was changed where it stood', () => {
  const first = linesOf(rows)
  const second = linesOf([['new', '0'], ['a', '1'], ['b', '!'], ['a', '1'], ['c', '3']], first)
  expect(second.ids).toEqual([4, 0, 1, 2, 3])
  expect(linesOf([['a', '1'], ['b', '!'], ['c', '3']], second).ids).toEqual([0, 1, 3])
})
