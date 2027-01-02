import { expect, test } from 'vitest'
import { bothTexts } from '../../store/ops.ts'
import { emptyDraft, toNewIssue, type IssueDraft } from './draft.ts'
import { aboutNew, draftIn, idOfNew, isNothing, linesIn, listRequest, parts, textsIn, textsOf, type Texts } from './kept.ts'

const begins = { team: 'TST', project: 7, priority: 2, parent: null } as const
const sha = (letter: string) => letter.repeat(64)
const full: IssueDraft = {
  id: 'a', team: 'WEB', title: ' Say who has it ', description: '\nMore\n\nteam TST', project: 3, parent: 'TST-1', status: 10, priority: 4,
  template: 5, kind: 'Defect', area: 'core', fields: ['Size=Small'],
  doneMeans: [{ id: '1', text: ' It is said ' }, { id: '2', text: '' }, { id: '3', text: '- with a dash' }],
  labels: [1, 2], owners: ['agent-a', 'owner'], startsOn: '2026-12-20', dueOn: '2026-12-31', files: [{ sha: sha('a'), name: 'two words.csv' }],
}
const empty: Texts = { title: '', description: '', done_means: '', picks: '' }

test('a draft comes back as it was written, spaces and empty lines and all', () => {
  const github = { url: 'https://github.com/a/b/pull/7#discussion_r42', label: 'Comment on pull request 7', parents: ['TST-1', 'TST-2'] }
  const fromComment = { ...emptyDraft('a', begins), github, title: 'Check the next line', parent: 'TST-2' }
  const opened = draftIn('a', textsOf(fromComment), begins)
  expect(opened).toEqual(fromComment)
  expect(toNewIssue(opened, [], [])).toMatchObject({ description: github.url, outside: true, parent: 'TST-2' })
  const planned = { ...full, cycle: 8, fields: ['Notes=First word ', 'Size=Small'] }
  expect(draftIn('a', textsOf(planned), begins, full.doneMeans)).toEqual(planned)
  const texts = textsOf(full)
  expect(texts.picks.match(/^(kind|type) .+$/gm)).toEqual(['kind Defect'])
  expect(draftIn('a', texts, begins, full.doneMeans)).toEqual(full)
  // From another window, or after the app was started again, nobody knows the names of its lines.
  expect(draftIn('a', textsOf(full), begins).doneMeans.map(({ text }) => text)).toEqual(full.doneMeans.map(({ text }) => text))
})

test('what was taken off again stays off, and only what nobody touched is as the last issue was', () => {
  const none = { ...full, project: null, priority: 0, status: null, dueOn: null, labels: [], owners: [], files: [] } as const
  expect(draftIn('a', textsOf(none), begins, none.doneMeans)).toEqual(none)
  expect(draftIn('b', empty, begins)).toEqual(emptyDraft('b', begins))
})

test('two texts that the store put together can still be read', () => {
  const mine = { ...full, project: null, priority: 1, labels: [2, 5], owners: ['agent-b'], doneMeans: [{ id: '1', text: 'Mine' }], files: [{ sha: sha('a'), name: 'two words.csv' }, { sha: sha('b'), name: 'b.csv' }] } as const
  const [there, here] = [textsOf(full), textsOf(mine)]
  const both = Object.fromEntries(parts.map((part) => [part, bothTexts(there[part], here[part], part)])) as unknown as Texts
  const draft = draftIn('a', both, begins)
  // Of what there can only be one of, the later one.
  expect(draft).toMatchObject({ team: 'WEB', project: null, priority: 1, dueOn: '2026-12-31' })
  expect(draft.labels).toEqual([1, 2, 5])
  expect(draft.owners).toEqual(['agent-a', 'owner', 'agent-b'])
  expect(draft.files.map(({ name }) => name)).toEqual(['two words.csv', 'b.csv'])
  expect(draft.doneMeans.map(({ text }) => text)).toEqual([' It is said ', '', '- with a dash', 'Mine'])
  expect(draft.title).toBe(' Say who has it   Say who has it ')
})

test('a line of "Done means" keeps its name while it is written, also by another window', () => {
  const before = [{ id: 'x', text: 'One' }, { id: 'y', text: 'Two' }]
  expect(linesIn('- One\n- Two', before)).toBe(before)
  expect(linesIn('- One\n- Two more', before)).toEqual([{ id: 'x', text: 'One' }, { id: 'y', text: 'Two more' }])
  expect(linesIn('- Two', before).map(({ text }) => text)).toEqual(['Two'])
  // One empty line, which somebody has just added, is not the same as none.
  expect(linesIn('- ', [])).toEqual([{ id: 'line-0', text: '' }])
  expect(linesIn('-', [])).toEqual([{ id: 'line-0', text: '' }])
  expect(linesIn('', before)).toEqual([])
})

test('what can’t be read in the picks is left out, and takes nothing else along', () => {
  const picks = `team TST\nproject seven\npriority 9\nlabel x\nfile nothing\nsomething\nowner agent-a`
  expect(draftIn('a', { ...empty, picks }, begins)).toMatchObject({ team: 'TST', project: null, priority: 0, labels: [], files: [], owners: ['agent-a'] })
})

test('a new issue is never taken for an issue that is there', () => {
  expect(idOfNew(aboutNew('a-1'))).toBe('a-1')
  expect(idOfNew('TST-1')).toBeUndefined()
  // A team that somebody has begun to add.
  expect(idOfNew('add-team')).toBeUndefined()
  // The store and the core go by dots.
  expect(aboutNew(crypto.randomUUID())).not.toContain('.')
  expect(isNothing(textsIn({}))).toBe(true)
  expect(isNothing(textsIn({ title: { from: '', text: 'x' } }))).toBe(false)
})

test('the same contents under two names are two files, also after they were kept', () => {
  const files = [{ sha: sha('a'), name: 'notes.txt' }, { sha: sha('a'), name: 'copy of notes.txt' }]
  expect(draftIn('a', textsOf({ ...full, files }), begins).files).toEqual(files)
  // The store puts two texts below each other, and the same file is in both.
  const both = `${textsOf({ ...full, files }).picks}\n\n${textsOf(full).picks}\nfile ${sha('a')} notes.txt`
  expect(draftIn('a', { ...textsOf(full), picks: both }, begins).files.map(({ name }) => name)).toEqual(['notes.txt', 'copy of notes.txt', 'two words.csv'])
})

test('saved list mode and word-keyed ticks round-trip through picks', () => {
  const listDraft: IssueDraft = {
    ...emptyDraft('l', begins),
    description: '- Alpha\n- Beta',
    list: 'title',
    listTicks: { on: ['1 Done item'], off: ['1 Alpha'] },
    round: 2,
  }
  expect(draftIn('l', textsOf(listDraft), begins)).toEqual(listDraft)
  expect(draftIn('l', { ...textsOf(listDraft), description: '' }, begins).list).toBeUndefined()
  // Put together with the picks of a window that hasn't heard of the second round.
  const older = textsOf({ ...listDraft, round: undefined })
  expect(draftIn('l', { ...older, picks: `${textsOf(listDraft).picks}\n\n${older.picks}` }, begins).round).toBe(2)
  // Still a number that the server takes, and another one each time.
  expect([0, 1, 2].map((round) => listRequest('0b6f4f3e-8a55-4c1e-9d0a-0fffffffffff', round))).toEqual([
    '0b6f4f3e-8a55-4c1e-9d0a-0fffffffffff', '0b6f4f3e-8a55-4c1e-9d0a-100000000000', '0b6f4f3e-8a55-4c1e-9d0a-100000000001',
  ])
})
