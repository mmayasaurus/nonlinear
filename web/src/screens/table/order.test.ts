import { describe, expect, test } from 'vitest'
import { known, madeUp } from '../../gallery/made-up.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { arrange, type Group } from '../issues/arrange.ts'
import { usualView } from '../issues/view.ts'
import { cellNextTo, heldAt, hold, inSentence, sorted, sortInAList, sortShown, sumOf, withStuckInPlace } from './order.ts'

const row = (number: number, more: Partial<IssueRow> = {}): IssueRow => ({ ...(madeUp.find(({ id }) => id === 'TST-17') as IssueRow), id: `TST-${String(number)}`, order: number, ...more })
const group = (id: string, ...rows: IssueRow[]): Group => ({ id, of: { by: 'area', area: id }, rows })
const says = (groups: readonly Group[]) => groups.map(({ id, rows }) => `${id}: ${rows.map((one) => one.id.slice(4)).join(' ')}`)

describe('a row whose cell is open', () => {
  const [a, b, c, d] = [row(1), row(2), row(3), row(4)]
  const before = [group('one', a, b, c), group('two', d)]
  const held = heldAt(before, 'TST-2')

  test('stays where it is when its value would move it to another group', () => {
    expect(says(hold([group('one', a, c), group('two', b, d)], held, [a, b, c, d]))).toEqual(['one: 1 2 3', 'two: 4'])
  })
  test('stays when another place in its own group would be right', () => {
    expect(says(hold([group('one', b, a, c), group('two', d)], held, [a, b, c, d]))).toEqual(['one: 1 2 3', 'two: 4'])
  })
  test('shows what it says now, and not what it said', () => {
    const now = { ...b, title: 'Another title' }
    expect(hold([group('one', a, c), group('two', now, d)], held, [a, now, c, d])[0]?.rows[1]?.title).toBe('Another title')
  })
  test('stays when a filter takes it away, and goes when it is in the trash', () => {
    expect(says(hold([group('one', a, c), group('two', d)], held, [a, b, c, d]))).toEqual(['one: 1 2 3', 'two: 4'])
    expect(says(hold([group('one', a, c), group('two', d)], held, [a, c, d]))).toEqual(['one: 1 3', 'two: 4'])
  })
  test('stays below the nearest row that is still above it', () => {
    expect(says(hold([group('one', c), group('two', a, b, d)], held, [a, b, c, d]))).toEqual(['one: 2 3', 'two: 1 4'])
    const last = heldAt([group('one', a, b, c)], 'TST-3')
    expect(says(hold([group('one', a), group('two', b, c)], last, [a, b, c]))).toEqual(['one: 1 3', 'two: 2'])
  })
  test('keeps its group if it was the only one in there', () => {
    const only = heldAt(before, 'TST-4')
    expect(says(hold([group('one', a, b, c, d)], only, [a, b, c, d]))).toEqual(['one: 1 2 3', 'two: 4'])
  })
  test('stays in place when the group right before its own goes away', () => {
    const three = [group('one', a), group('two', b), group('three', c), group('four', d)]
    const only = heldAt(three, 'TST-3')
    // Group "two" is gone, and "one" is still above "three".
    expect(says(hold([group('one', a, b), group('four', c, d)], only, [a, b, c, d]))).toEqual(['one: 1 2', 'three: 3', 'four: 4'])
    // Both groups above are gone, and a new group came at the top, while "four" is still below.
    const zero = group('zero', a, b)
    expect(says(hold([zero, group('four', c, d)], only, [a, b, c, d]))).toEqual(['zero: 1 2', 'three: 3', 'four: 4'])
    // Everything around it is gone except one group, and it was not the first one.
    const last = heldAt([group('one', a), group('two', b)], 'TST-2')
    expect(says(hold([group('zero', a, b)], last, [a, b]))).toEqual(['zero: 1', 'two: 2'])
  })
  test('without one nothing changes', () => {
    expect(hold(before, null, [a, b, c, d])).toBe(before)
    expect(heldAt(before, 'TST-9')).toBeNull()
  })
})

describe('where Enter and Tab lead', () => {
  const go = (r: string, column: string, way: Parameters<typeof cellNextTo>[1]) => {
    const to = cellNextTo({ row: r, column }, way, ['1', '2', '3'], ['title', 'due', 'hours'])
    return `${to.row} ${to.column}`
  }
  test('down, and in the last row it stays', () => {
    expect([go('1', 'due', 'down'), go('3', 'due', 'down'), go('2', 'due', 'up'), go('1', 'due', 'up')]).toEqual(['2 due', '3 due', '1 due', '1 due'])
  })
  test('right, from the last column to the next row, and in the last cell it stays', () => {
    expect([go('1', 'due', 'right'), go('1', 'hours', 'right'), go('3', 'hours', 'right')]).toEqual(['1 hours', '2 title', '3 hours'])
  })
  test('and the same to the left', () => {
    expect([go('2', 'due', 'left'), go('2', 'title', 'left'), go('1', 'title', 'left')]).toEqual(['2 title', '1 hours', '1 title'])
  })
  test('from a cell that is gone it leads nowhere', () => {
    expect(go('7', 'due', 'down')).toBe('7 due')
  })
})

test('what is empty stands at the end in both directions, and what is alike keeps its order', () => {
  const [a, b, c, d] = [row(1, { due_on: '2026-12-30' }), row(2, { due_on: null }), row(3, { due_on: '2026-12-24' }), row(4, { due_on: '2026-12-30' })]
  const compare = { of: (one: IssueRow, other: IssueRow) => (one.due_on ?? '').localeCompare(other.due_on ?? ''), isEmpty: ({ due_on }: IssueRow) => due_on === null }
  expect(says(sorted([group('all', a, b, c, d)], compare, false))).toEqual(['all: 3 1 4 2'])
  expect(says(sorted([group('all', a, b, c, d)], compare, true))).toEqual(['all: 1 4 3 2'])
})

test('a heading and the order of a list are the same thing where a list has that order', () => {
  expect(sortShown('due', {})).toEqual({ by: 'due', isDown: false })
  expect(sortShown('updated', {})).toEqual({ by: 'updated', isDown: true })
  expect(sortShown('in_status', {})).toEqual({ by: 'in_status', isDown: true })
  expect(sortShown('hand', {})).toBeUndefined()
  expect(sortShown('own 2', {})).toEqual({ by: 'own 2', isDown: false })
  expect(sortShown('due', { sort: { by: 'own 2', isDown: true } })).toEqual({ by: 'own 2', isDown: true })
  expect(sortInAList({ by: 'due', isDown: false })).toBe('due')
  expect(sortInAList({ by: 'in_status', isDown: true })).toBe('in_status')
  expect(sortInAList({ by: 'due', isDown: true })).toBeUndefined()
  expect(sortInAList({ by: 'own 2', isDown: false })).toBe('own 2')
  expect(sortInAList({ by: 'own 2', isDown: true })).toBeUndefined()
})

test('a stuck issue stands with those of its status, and nothing is lost on the way', () => {
  const groups = arrange(madeUp, usualView, '2026-12-26', known)
  expect(groups[0]?.id).toBe('stuck')
  const now = withStuckInPlace(groups, usualView, '2026-12-26', known)
  expect(now.map(({ of }) => of.by)).not.toContain('stuck')
  const its = now.find(({ rows }) => rows.some(({ id }) => id === 'TST-21'))
  expect(its?.of).toMatchObject({ by: 'status', kind: 'progress' })
  // It is still the same object, with its flags.
  expect(its?.rows.find(({ id }) => id === 'TST-21')).toBe(madeUp.find(({ id }) => id === 'TST-21'))
  const ids = (all: readonly Group[]) => all.flatMap(({ rows }) => rows.map(({ id }) => id)).sort()
  expect(ids(now)).toEqual(ids(groups))
})

test('also if the filter asks for what is stuck', () => {
  const view = { ...usualView, filter: [{ by: 'flag' as const, is: true, any: ['stuck'] }] }
  const now = withStuckInPlace(arrange(madeUp, view, '2026-12-26', known), view, '2026-12-26', known)
  expect(now.flatMap(({ rows }) => rows.map(({ id }) => id))).toEqual(['TST-21'])
})

test('a sum leaves out what is empty, and without any number there is none', () => {
  const of = ({ due_on }: IssueRow) => (due_on === null ? null : Number(due_on))
  expect(sumOf([row(1, { due_on: '0.1' }), row(2, { due_on: null }), row(3, { due_on: '0.2' })], of)).toBe(0.3)
  expect(sumOf([row(1, { due_on: '0' })], of)).toBe(0)
  expect(sumOf([row(1, { due_on: null })], of)).toBeNull()
})

test('the name of a field inside a sentence', () => {
  expect(['Hours saved', 'GPU hours', 'x', ''].map(inSentence)).toEqual(['hours saved', 'GPU hours', 'x', ''])
})
