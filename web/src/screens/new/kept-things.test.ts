import { expect, test } from 'vitest'
import { fewBasics } from '../../store/listed.ts'
import type { DraftLine } from '../../store/store.ts'
import { keptThings, saidOf } from './kept-things.ts'

const draft = (about: string, name: string, text: string, at: number | null = 1): DraftLine => ({ about, name, text, from: '', at })
const known = {
  ...fewBasics,
  projects: [{ id: 7, team: 'TST', name: 'Wool' }] as never,
  crew: [{ id: 3, name: 'agent-a' }] as never,
}
const begins = { team: 'TST', project: null, priority: 0, parent: null } as const
const said = (...drafts: DraftLine[]) => keptThings(drafts).map((thing) => saidOf(thing, known, begins))

test('what was written in one form is one thing, and anything else stands for itself', () => {
  const things = keptThings([
    draft('new-a', 'title', 'Dye', null), draft('TST-1', 'comment', 'So'), draft('new-a', 'picks', 'team TST'), draft('TST-1', 'title', 'Spin'),
    draft('team-TST', 'new project name', 'Wool'), draft('team-TST', 'new project mark', 'blue'), draft('crew', 'new name', 'x'), draft('crew', 'agent 3 name', 'y'),
  ])
  expect(things.map(({ id, drafts, at }) => [id, drafts.length, at])).toEqual([
    ['a', 2, null], ['TST-1 comment', 1, 1], ['TST-1 title', 1, 1], ['team-TST new project', 2, 1], ['crew agent new', 1, 1], ['crew agent 3', 1, 1],
  ])
})

test('each says what it belongs to, and where it is written on', () => {
  expect(said(draft('new-a', 'description', 'More words'), draft('new-a', 'done_means', '- It is blue'))).toEqual([
    { title: 'A new issue without a title', words: 'More words\nIt is blue', at: { screen: '/new' } },
  ])
  expect(said(draft('TST-1', 'title', 'Spin'), draft('TST-1', 'comment', 'So'), draft('TST-1', 'answer 4', 'Yes'), draft('TST-1', 'something', 'x')).map(({ title }) => title)).toEqual([
    'The title of TST-1', 'A comment on TST-1', 'An answer to a question about TST-1', 'Something about TST-1',
  ])
  expect(said(draft('project-7', 'goal', 'Soft'), draft('project-7', 'new rule', 'Wash first'))).toEqual([
    { title: 'The goal of Wool', words: 'Soft', at: { screen: '/project/:project/settings', parts: { project: 7 } } },
    { title: 'Something new for the shared brain of Wool', words: 'Wash first', at: { screen: '/project/:project/:page?', parts: { project: 7, page: 'brain' } } },
  ])
  // What the form keeps for itself is nothing that anybody wrote.
  expect(said(draft('crew', 'agent 3 was', '{"id":3}'), draft('crew', 'agent 3 name', 'agent-x'))).toMatchObject([{ title: 'A change to agent-a', words: 'agent-x' }])
})

test('what belongs to something that is gone says so, and keeps its words', () => {
  expect(said(draft('project-9', 'goal', 'Soft'), draft('crew', 'agent 9 name', 'x'), draft('team-OLD', 'name', 'Older'), draft('odd', 'one', 'Words'))).toMatchObject([
    { title: 'The goal of a project', words: 'Soft', isGone: true }, { words: 'x', isGone: true }, { words: 'Older', isGone: true }, { title: 'Something that you wrote', words: 'Words' },
  ])
})

test('what was written in the first start says in which step, and leads back there', () => {
  expect(keptThings([draft('welcome', 'prefix', 'WOO'), draft('welcome', 'team', 'Wool'), draft('welcome', 'agent', 'agent-x')]).map(({ id }) => id)).toEqual(['welcome team', 'welcome agent'])
  const at = { screen: '/welcome' }
  expect(said(draft('welcome', 'prefix', 'WOO'), draft('welcome', 'team', 'Wool'), draft('welcome', 'folder', '/Volumes/Old'), draft('welcome', 'agent', 'agent-x'))).toEqual([
    { title: 'Your first team', words: 'Wool\nWOO', at }, { title: 'A second backup folder', words: '/Volumes/Old', at }, { title: 'Your first agent', words: 'agent-x', at },
  ])
})
