import { expect, test } from 'vitest'
import type { Checked, PageLine } from './made-of.ts'
import { afterGone, fromTop, insideOf, inTree, nextTo } from './tree.ts'
import { needsCheck, stateInTable, stateOf, versionInWords, whosePage } from './words.ts'

const page = (id: number, parent: number | null = null): PageLine => ({
  id, name: `Page ${String(id)}`, parent, project: 1, owner: 'owner', checked: 'no', writer: 'owner', at: 0,
})
const ids = (pages: readonly PageLine[]) => pages.map(({ id }) => id)

test('pages lie in each other, in the order in which they came', () => {
  const tree = inTree([page(1), page(3, 2), page(2, 1), page(4), page(5, 1)])
  expect(ids(fromTop(tree))).toEqual([1, 2, 3, 5, 4])
  expect(ids(insideOf(tree, 1))).toEqual([2, 3, 5])
  expect(ids(insideOf(tree, 3))).toEqual([])
})

test('no page is lost: not one whose page is gone, and not one that lies in itself', () => {
  expect(ids(fromTop(inTree([page(2, 99), page(1)])))).toEqual([2, 1])
  expect(ids(fromTop(inTree([page(1, 1), page(2, 3), page(3, 2), page(4)]))).sort()).toEqual([1, 2, 3, 4])
})

test('when a page goes with all that lies in it, the next one is looked at, else the one before', () => {
  const tree = inTree([page(1), page(2, 1), page(3, 1), page(4)])
  expect(afterGone(tree, 1)?.id).toBe(4)
  expect(afterGone(tree, 2)?.id).toBe(3)
  expect(afterGone(tree, 4)?.id).toBe(3)
  expect(afterGone(inTree([page(1), page(2, 1)]), 1)).toBeUndefined()
  expect(ids(nextTo(tree, 3))).toEqual([4, 2, 1])
})

test('how far a page can be trusted is said in words, wherever it stands', () => {
  const today = '2026-12-29'
  const all: Checked[] = ['no', { until: '2027-01-23' }, { due: '2026-12-03' }, { changed_since: { by: 'agent-a' } }]
  expect(all.map((one) => stateOf(one, today).says)).toEqual(['Not checked yet', 'Checked, good until January 23', 'Needs a fresh look', 'Changed since it was checked'])
  expect(all.map((one) => stateInTable(one, today).says)).toEqual(['Not yet', 'Until January 23', 'Needs a fresh look', 'Changed since then'])
  expect(all.map(needsCheck)).toEqual([false, false, true, true])
})

test('whose page it is, and what made a version', () => {
  expect([whosePage('owner'), whosePage('agent-a'), whosePage(null)]).toEqual(['Your page', 'agent-a’s page', 'Nobody looks after it'])
  expect(versionInWords({ version: 2, author: 'owner', how: 'not_taken', at: 0 })).toBe('What you wrote wasn’t taken')
  expect(versionInWords({ version: 2, author: 'agent-a', how: 'put_back', at: 0 })).toBe('agent-a put an earlier one back')
})
