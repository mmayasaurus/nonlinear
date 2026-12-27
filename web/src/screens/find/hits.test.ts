import { expect, test } from 'vitest'
import { countOf, inGroups, titleOf, type SearchHit } from './hits.ts'

const hit = (kind: string, id: string, more: Partial<SearchHit> = {}): SearchHit => ({
  kind, id, title: `Title of ${id}`, snippet: 'the marker', outside: false, by: 'agent-a', reported: false, ...more,
})
const hits = [hit('learned', '4'), hit('comment', 'TST-21'), hit('issue', 'TST-35'), hit('comment', 'TST-21'), hit('issue', 'TST-21'), hit('file', '9'), hit('rule', '4'), hit('decision', '5')]

test('they stand in their groups, in the order of the server, and each is counted once', () => {
  expect(inGroups(hits, 'all').map(({ id, hits: some }) => [id, some.map(({ hit: one }) => `${one.kind} ${one.id}`)])).toEqual([
    ['issues', ['issue TST-35', 'issue TST-21']],
    ['comments', ['comment TST-21', 'comment TST-21']],
    ['files', ['file 9']],
    ['brain', ['learned 4', 'rule 4', 'decision 5']],
  ])
  expect(inGroups(hits, 'brain').map(({ id }) => id)).toEqual(['brain'])
  expect(inGroups([], 'all')).toEqual([])
  expect([countOf(hits, 'all'), countOf(hits, 'issues'), countOf(hits, 'comments'), countOf(hits, 'files'), countOf(hits, 'brain')]).toEqual([8, 2, 2, 1, 3])
})

test('a kind that isn’t known here is shown all the same', () => {
  expect(inGroups([hit('something', '1')], 'all').map(({ id }) => id)).toEqual(['brain'])
})

test('two that say the same on one issue have keys of their own, and keep them when others come', () => {
  const keys = (some: SearchHit[]) => inGroups(some, 'all').flatMap(({ hits: all }) => all.map(({ key }) => key))
  expect(new Set(keys(hits)).size).toBe(hits.length)
  const more = [hit('comment', 'TST-2'), ...hits]
  expect(keys(more)).toEqual(expect.arrayContaining(keys(hits)))
})

test('the first line says what it is', () => {
  expect(titleOf(hit('issue', 'TST-21', { title: 'Bring them over' }))).toBe('TST-21, Bring them over')
  expect(titleOf(hit('comment', 'TST-21', { by: 'agent-b' }))).toBe('agent-b on TST-21')
  expect(titleOf(hit('comment', 'TST-21', { by: 'owner' }))).toBe('You on TST-21')
  expect(titleOf(hit('file', '9', { title: 'marker.csv' }))).toBe('marker.csv')
  expect(titleOf(hit('learned', '4', { title: 'Use the marker' }))).toBe('Use the marker')
})
