import { shouldAsk, stillReading } from './look.ts'
import { expect, test } from 'vitest'
import { leadsTo } from './leads.ts'
import { aboutFile, alreadyShown, countOf, inGroups, MOST, titleOf, whatShows, whoOf, type SearchHit } from './hits.ts'

const hit = (kind: string, id: string, more: Partial<SearchHit> = {}): SearchHit => ({
  kind, id, title: `Title of ${id}`, snippet: 'the marker', outside: false, by: 'agent-a', by_person: false, authors: ['agent-a'], reported: false, at: 0, place: 'title',
  project: null, comment: null, file: null, versions: null, ...more,
})
const hits = [hit('learned', '4'), hit('comment', 'TST-21'), hit('issue', 'TST-35'), hit('comment', 'TST-21'), hit('issue', 'TST-21'), hit('file', 'TST-21', { snippet: 'marker.csv', file: 9, versions: 2 }), hit('rule', '4'), hit('decision', '5')]

/** As the core sends a file: `id` and `title` are its issue's, and its own name is the `snippet`. */
const aFile = hit('file', 'TST-21', { title: 'Bring them over', snippet: 'marker.csv', place: 'file', file: 9, versions: 1 })

test('they stand in their groups, in the order of the server, and each is counted once', () => {
  expect(inGroups(hits, 'all').map(({ id, hits: some }) => [id, some.map(({ hit: one }) => `${one.kind} ${one.id}`)])).toEqual([
    ['issues', ['issue TST-35', 'issue TST-21']],
    ['comments', ['comment TST-21', 'comment TST-21']],
    ['files', ['file TST-21']],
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

test('an instant issue in the command menu still has distinct passage destinations', () => {
  const instant = new Set(['TST-21'])
  const places = ['title', 'id', 'description', 'done_means']
  expect(places.filter((place) => !alreadyShown(hit('issue', 'TST-21', { place }), instant))).toEqual(['description', 'done_means'])
})

test('an issue line and a later PDF page keep their destinations', () => {
  const at = { id: 9, version: 2, from: 32, to: 55, line: 57, pdf_page: 3 }
  const open = (one: SearchHit) => leadsTo({ ...one, match: { hit: one, at, heading: [], why: 'words', checked: null } }, () => true, 'marker')
  expect([open(hit('issue', 'TST-21', { place: 'done_means' })), open(aFile)]).toEqual([
    '/issue/TST-21?found=done_means&line=57',
    '/issue/TST-21/file/9?version=2&found=9.2.32.55.3',
  ])
})

test('the first line says what it is', () => {
  expect(titleOf(hit('issue', 'TST-21', { title: 'Bring them over' }))).toBe('TST-21, Bring them over')
  expect(titleOf(hit('comment', 'TST-21', { by: 'agent-b' }))).toBe('agent-b on TST-21')
  expect(titleOf(hit('comment', 'TST-21', { by: 'owner' }))).toBe('You on TST-21')
  expect(titleOf(aFile)).toBe('marker.csv')
  expect(titleOf(hit('learned', '4', { title: 'Use the marker' }))).toBe('Use the marker')
})

test('below the name of a file stands its issue, and how many versions it has if there is more than one', () => {
  expect(aboutFile(aFile)).toBe('On TST-21, Bring them over')
  expect(aboutFile({ ...aFile, versions: 2 })).toBe('On TST-21, Bring them over, 2 versions')
  // An older server doesn't say how many.
  expect(aboutFile({ ...aFile, versions: null })).toBe('On TST-21, Bring them over')
  expect(aboutFile({ ...aFile, title: '', versions: 3 })).toBe('On TST-21, 3 versions')
})

test('while the answer for the typed words isn’t there, only what fits them stays, and nothing says that nothing was found', () => {
  const found = { words: 'marker', hits: [hit('issue', 'TST-21'), hit('issue', 'TST-35', { snippet: 'the marker of each page' })] }
  expect(whatShows(found, ' marker ')).toMatchObject({ hits: found.hits, isSearching: false, isNothing: false, isMore: false })
  expect(whatShows(found, 'marker page')).toMatchObject({ hits: [found.hits[1]], isSearching: true, isNothing: false })
  expect(whatShows(found, 'markr')).toMatchObject({ hits: [], isSearching: true, isNothing: false })
  expect(whatShows({ words: 'markr', hits: [] }, 'markr')).toMatchObject({ hits: [], isSearching: false, isNothing: true })
  expect(whatShows(found, '  ')).toMatchObject({ hits: [], isSearching: false, isNothing: false })
})

test('only the server knows whether another part follows the results already here', () => {
  const many = Array.from({ length: MOST + 50 }, (_, i) => hit('issue', `TST-${String(i)}`))
  const shown = whatShows({ words: 'marker', hits: many }, 'marker')
  expect(shown.hits).toHaveLength(many.length)
  expect(shown.isMore).toBe(false)
  expect(whatShows({ words: 'marker', hits: many.slice(0, 200) }, 'marker').isMore).toBe(false)
  // The server sent 200 and says that it has more.
  expect(whatShows({ words: 'marker', hits: many.slice(0, 200), more: true }, 'marker').isMore).toBe(true)
})

test('an issue shows who has it now, and everything else who wrote it', () => {
  const claim = { crew: 'agent-b', kind: 'work', since: 0, last_heard: 0, running_quiet: false }
  const row = { claim } as SearchHit['row']
  expect(whoOf(hit('issue', 'TST-21', { by: 'owner', row }))).toBe('agent-b')
  expect(whoOf(hit('issue', 'TST-21', { by: 'owner' }))).toBeUndefined()
  expect(whoOf(hit('comment', 'TST-21', { by: 'owner', row }))).toBe('owner')
})

test('WhileReading asks once for a new report, even if each search sees another batch', () => {
  const last = { current: undefined }
  const ask = (remaining: number, before: number) => shouldAsk(last, remaining, null, {
    hits: [], closest: null, by_words_only: null, total: 0, more: 0, more_from: [],
    progress: { done: 0, remaining: before, total: 1, reading: true, failed: 0 },
  })
  expect(ask(768, 800)).toBe(true)
  expect(ask(768, 736)).toBe(false)
  expect(ask(704, 704)).toBe(false)
  expect(ask(704, 672)).toBe(false)
  expect(ask(640, 672)).toBe(true)
  const cold = {
    hits: [], closest: null, by_words_only: 'Starting', total: 0, more: 0, more_from: [],
    progress: { done: 1, remaining: 0, total: 1, reading: false, failed: 0 },
  }
  expect(stillReading(cold)).toBe(true)
  expect(stillReading({ ...cold, by_words_only: null })).toBe(false)
  expect(stillReading({ ...cold, progress: null })).toBe(false)
  expect(stillReading({ ...cold, progress: null, reading_pdfs: true })).toBe(true)
})
