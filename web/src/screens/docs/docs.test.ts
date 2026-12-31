import { expect, test } from 'vitest'
import type { Checked, PageLine } from './made-of.ts'
import { oneStep } from './moving.ts'
import { fromTop, inGroups, insideOf, inTree, nextTo } from './tree.ts'
import { untilOf } from './check.tsx'
import { needsCheck, piecesInWords, stateInTable, stateOf, versionInWords, whosePage } from './words.ts'

const page = (id: number, parent: number | null = null): PageLine => ({
  id, name: `Page ${String(id)}`, parent, project: 1, owner: 'owner', checked: 'no', writer: 'owner', at: 0, private: false, only_owner_writes: false,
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
  const next = (pages: PageLine[], id: number) => ids(nextTo(fromTop(inTree(pages)), id, insideOf(inTree(pages), id)))
  const all = [page(1), page(2, 1), page(3, 1), page(4)]
  expect(next(all, 1)).toEqual([4])
  expect(next(all, 2)).toEqual([3, 4, 1])
  expect(next(all, 4)).toEqual([3, 2, 1])
  expect(next([page(1), page(2, 1)], 1)).toEqual([])
  expect(next(all, 3)).toEqual([4, 2, 1])
})

test('pages that only the owner sees are a group of their own, and none of the others stands in one', () => {
  const own = (id: number, parent: number | null = null) => ({ ...page(id, parent), private: true })
  const { shared, own: its } = inGroups([page(1), own(2, 1), own(3), own(4, 3), page(5, 3)])
  expect(ids(fromTop(shared))).toEqual([1, 5])
  expect(ids(fromTop(its))).toEqual([2, 3, 4])
  expect(ids(insideOf(its, 3))).toEqual([4])
})

test('a page is good for a month at first, for as long as somebody picks, or for good', () => {
  expect((['month', 'quarter', 'day', 'good'] as const).map((one) => untilOf(one, '2026-01-31', '2026-05-05'))).toEqual(['2026-02-28', '2026-04-30', '2026-05-05', null])
})

test('what was taken out, and what both changed, is called what it is', () => {
  expect(piecesInWords(['Some words.', 'More words.'])).toBe('2 paragraphs')
  expect([piecesInWords(['| a | b |']), piecesInWords(['- a', '2. b']), piecesInWords(['# a']), piecesInWords(['```\na\n```', '~~~\nb'])]).toEqual(['1 row', '2 points', '1 title', '2 blocks of code'])
  expect(piecesInWords(['# a', 'b'])).toBe('2 pieces')
})

test('how far a page can be trusted is said in words, wherever it stands', () => {
  const today = '2026-12-29'
  const all: Checked[] = ['no', { until: '2027-01-23' }, { until: null }, { due: '2026-12-03' }, { changed_since: { by: 'agent-a' } }]
  expect(all.map((one) => stateOf(one, today).says)).toEqual(['Not checked yet', 'Checked, valid until January 23', 'Checked, no expiration', 'Needs a fresh look', 'Changed since it was checked'])
  expect(all.map((one) => stateInTable(one, today).says)).toEqual(['Not yet', 'Until January 23', 'No expiration', 'Needs a fresh look', 'Changed since then'])
  expect(all.map(needsCheck)).toEqual([false, false, false, true, true])
})

test('whose page it is, and what made a version', () => {
  expect([whosePage('owner'), whosePage('agent-a'), whosePage(null)]).toEqual(['Your page', 'agent-a’s page', 'No owner'])
  const version = { version: 2, author: 'agent-a', how: 'written', at: 0, places: 0, left_out: 0, checked_by: null } as const
  expect(versionInWords({ ...version, author: 'owner', how: 'not_taken' })).toBe('Your changes weren’t applied')
  expect(versionInWords({ ...version, how: 'not_taken', left_out: 2 })).toBe('agent-a left out 2 paragraphs, so this version wasn’t applied')
  expect(versionInWords({ ...version, how: 'put_back' })).toBe('agent-a restored an earlier version')
  expect([versionInWords(version), versionInWords({ ...version, places: 1 })]).toEqual(['agent-a edited this page', 'agent-a changed 1 place'])
  expect(versionInWords({ ...version, version: 1, author: 'owner' })).toBe('You created this page')
  expect(versionInWords({ ...version, places: 3, checked_by: 'owner' })).toBe('You checked it')
})

test('one step passes only what stands beside a page in the list, and not one of the owner’s own', () => {
  const pages = [page(1), page(2, 1), { ...page(3, 1), private: true }, page(4, 1), page(5, 1)]
  expect(oneStep(pages, 2, 1)).toEqual({ parent: 1, above: 5 })
  expect(oneStep(pages, 4, -1)).toEqual({ parent: 1, above: 2 })
  expect(oneStep(pages, 3, 1)).toBeUndefined()
})
