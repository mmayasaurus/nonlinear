import { expect, test } from 'vitest'
import { fewBasics } from '../../store/listed.ts'
import type { DraftLine } from '../../store/store.ts'
import { formatChatFiles, parseChatFiles } from '../chats/live.tsx'
import { modelEdits } from '../crew/own-models.tsx'
import { timeWords } from '../repeats/words.ts'
import { isLeftOut, keptThings, saidOf } from './kept-things.ts'

const draft = (about: string, name: string, text: string, at: number | null = 1): DraftLine => ({ about, name, text, from: '', at })
const known = {
  ...fewBasics,
  projects: [{ id: 7, team: 'TST', name: 'Wool' }] as never,
  crew: [{ id: 3, name: 'agent-a' }] as never,
}
const begins = { team: 'TST', project: null, priority: 0, parent: null } as const
const said = (...drafts: DraftLine[]) => keptThings(drafts).map((thing) => saidOf(thing, known, begins))

test('what was written in one form is one thing, and anything else stands for itself', () => {
  const choices = keptThings([draft('room-everyone', 'become m1 project', '-1'), draft('room-everyone', 'become m2 project', '7'), draft('room-everyone', 'become m2', '')])
  expect(choices.map((thing) => isLeftOut(thing, undefined, {}))).toEqual([true, true])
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
    { title: 'Untitled issue', words: 'More words\nIt is blue', at: { screen: '/new' } },
  ])
  expect(said(draft('TST-1', 'title', 'Spin'), draft('TST-1', 'comment', 'So'), draft('TST-1', 'answer 4', 'Yes'), draft('TST-1', 'something', 'x')).map(({ title }) => title)).toEqual([
    'The title of TST-1', 'A comment on TST-1', 'An answer to a question about TST-1', 'Something about TST-1',
  ])
  const sized = { ...known, teams: known.teams.map((team) => ({ ...team, prefix: 'TST', estimates: { scale: 'shirts', longer: false, zero: false, split_above: null } as const })) }
  expect(keptThings([draft('TST-1', 'vote 3 size', '5'), draft('TST-1', 'vote 3 why', 'Two screens')]).map((thing) => saidOf(thing, sized, begins))).toEqual([
    { title: 'Your vote on TST-1', words: 'L\nTwo screens', at: { screen: '/issue/:issue', parts: { issue: 'TST-1' } } },
  ])
  expect(said(
    draft('project-7', 'update', 'Mine'), draft('project-7', 'update health 9', 'on_track'),
    draft('project-7', 'update 9', 'Their draft'), draft('project-7', 'correction 2', 'My correction'),
  )).toMatchObject([
    { words: 'Mine', at: { choices: { way: 'updates', draft: '0' } } },
    { words: 'Their draft', at: { choices: { way: 'updates', draft: '9' } } },
    { words: 'My correction', at: { choices: { way: 'updates', correction: '2' } } },
  ])
  expect(said(draft('project-7', 'goal', 'Soft'), draft('project-7', 'new rule', 'Wash first'))).toEqual([
    { title: 'The goal of Wool', words: 'Soft', at: { screen: '/project/:project/settings', parts: { project: 7 } } },
    { title: 'Something new for the shared brain of Wool', words: 'Wash first', at: { screen: '/project/:project/:page?', parts: { project: 7, page: 'brain' } } },
  ])
  expect(said(
    draft('page-2', 'text-7', 'Page'), draft('canvas-8', 'note place', 'Position'), draft('canvas-8', 'note', 'Note'),
    draft('canvas-8', 'part screen|0/1', 'Keep this'), draft('note-3', 'answer', 'Reply'), draft('room-project-7', 'comment names', 'Names'), draft('room-project-7', 'comment', 'Message'),
    draft('template-all-new', 'Title', 'Title'), draft('rules-1', 'new', 'Rule'),
  )).toMatchObject([
    { words: 'Page' }, { words: 'Note', at: { parts: { canvas: '8' } } }, { words: 'Keep this' }, { words: 'Reply' },
    { words: 'Message', at: { choices: { room: 'room-project-7' } } }, { words: 'Title' }, { words: 'Rule' },
  ])
  // The fields of a form are one draft, and nobody reads them as they are kept.
  expect(said(draft('crew', 'api key', '{"companyId":"other","customName":"My service","address":""}'))).toMatchObject([{ title: 'A new API key', words: 'My service' }])
  expect(said({ ...draft('crew', 'model 4', '{"more":"--gpu-share 80"}'), from: 'model-a' })).toEqual([
    { title: 'Model settings', words: 'model-a', at: { screen: '/settings/:page?', parts: { page: 'models' } } },
  ])
  // Of what was picked there the name says enough.
  expect(said(draft('crew', 'agent 3 teams', 'only TST'), draft('crew', 'agent 3 name', 'agent-x'))).toMatchObject([{ title: 'A change to agent-a', words: 'agent-x' }])
})

test('a model draft keeps its startup edits and leaves out credentials', () => {
  const words = (name: string) => ({ words: { name, label: name, says: '', usual: '' } })
  const row = { can_start: [words('more'), words('password'), words('api_key'), { number: { name: 'context', label: '', says: '', from: 0, to: 100, usual: 0 } }] }
  const edits = { more: '--thinking-token-budget 500', context: 0 }
  expect(modelEdits(row, { ...edits, password: 'example', api_key: 'example', removed: true })).toEqual(edits)
  for (const more of ['--served-model-name token', '--max-tokens 4000']) expect(modelEdits(row, { more })).toEqual({ more })
  for (const more of ['--api-key example', '--password=example', 'HF_TOKEN=example']) {
    expect(modelEdits(row, { more, context: '-' })).toEqual({ context: '-' })
  }
})

test('what belongs to something that is gone says so, and keeps its words', () => {
  const names = { ...known, initiatives: [{ id: 1, name: 'First goal' }] }
  const goals = keptThings([draft('initiative-2', 'parent', '1'), draft('initiative-2', 'projects', '7 8')])
  expect(goals.map((thing) => saidOf(thing, names, begins).words)).toEqual(['Parent initiative: First goal\nProjects: Wool, a project that’s gone'])
  expect(said(draft('project-9', 'goal', 'Soft'), draft('crew', 'agent 9 name', 'x'), draft('team-OLD', 'name', 'Older'), draft('odd', 'one', 'Words'))).toMatchObject([
    { title: 'The goal of a project', words: 'Soft', isGone: true }, { words: 'x', isGone: true }, { words: 'Older', isGone: true }, { title: 'Something that you wrote', words: 'Words' },
  ])
})

test('what was written in the first start says in which step, and leads back there', () => {
  expect(keptThings([draft('welcome', 'prefix', 'WOO'), draft('welcome', 'team', 'Wool'), draft('welcome', 'agent', 'agent-x')]).map(({ id }) => id)).toEqual(['welcome team', 'welcome agent'])
  const at = { screen: '/welcome' }
  expect(said(draft('welcome', 'prefix', 'WOO'), draft('welcome', 'team', 'Wool'), draft('welcome', 'folder', '/Volumes/Old'), draft('welcome', 'agent', 'agent-x'))).toEqual([
    { title: 'Your first team', words: 'Wool\nWOO', at }, { title: 'Second backup folder', words: '/Volumes/Old', at }, { title: 'Your first agent', words: 'agent-x', at },
  ])
  // Once the first start has moved on or ended, /welcome can't show an earlier step's words.
  const atStep = (step: 'team' | 'backup' | 'agent' | 'over') =>
    keptThings([draft('welcome', 'team', 'Wool'), draft('welcome', 'folder', '/Volumes/Old')]).map((thing) => saidOf(thing, known, begins, step).at)
  expect(atStep('team')).toEqual([at, undefined])
  expect(atStep('backup')).toEqual([undefined, at])
  expect(atStep('over')).toEqual([undefined, undefined])
})

test('a new project draft keeps its team, and loses its destination when that team is gone', () => {
  expect(said(draft('team-TST', 'new project name', 'Wool'), draft('team-TST', 'new project goal', 'Warm'))).toEqual([
    { title: 'A new project in Test', words: 'Wool\nWarm', at: { screen: '/projects/new', choices: { team: 'TST' } } },
  ])
  expect(said(draft('team-OLD', 'new project name', 'Wool'))).toEqual([
    { title: 'A new project', words: 'Wool', at: { screen: '/projects/new', choices: { team: 'OLD' } }, isGone: true },
  ])
  expect(said(draft('odd', 'new project name', 'Wool'))).toEqual([
    { title: 'Something that you wrote', words: 'Wool' },
  ])
})

test('each destination keeps the draft’s page and scope, and leaves Copy it where the screen can’t show the words', () => {
  // Team settings tabs: statuses, labels, group renames, and a new team.
  expect(keptThings([
    draft('team-TST', 'new status name', 'Blocked'), draft('team-TST', 'new status kind', 'todo'),
    draft('team-TST', 'new label name', 'Small'), draft('team-TST', 'new label group', 'Size'),
    draft('add-team', 'name', 'Website'), draft('add-team', 'prefix', 'WEB'), draft('add-team', 'like', 'TST'),
  ]).map(({ id }) => id)).toEqual(['team-TST new status', 'team-TST new label', 'add-team team'])

  expect(said(
    draft('team-TST', 'new status name', 'Blocked'),
    draft('team-TST', 'new label name', 'Small'),
    draft('team-TST', 'name of the group Size', 'Fit'),
    draft('add-team', 'name', 'Website'),
    draft('add-team', 'prefix', 'WEB'),
  )).toEqual([
    { title: 'A new status in Test', words: 'Blocked', at: { screen: '/team/:team/settings/:page?', parts: { team: 'TST', page: 'issue-fields' }, choices: { setting: 'team-statuses' } } },
    { title: 'A new label in Test', words: 'Small', at: { screen: '/team/:team/settings/:page?', parts: { team: 'TST', page: 'issue-fields' }, choices: { setting: 'team-labels' } } },
    { title: 'Another name for the group Size in Test', words: 'Fit', at: { screen: '/team/:team/settings/:page?', parts: { team: 'TST', page: 'issue-fields' }, choices: { setting: 'team-labels' } } },
    { title: 'A new team', words: 'Website\nWEB', at: { screen: '/teams/new' } },
  ])

  // "How to work here" lives on Shared brain, not in Project settings.
  expect(said(draft('project-7', 'agreement', 'Ask first'), draft('project-7', 'new learned', 'Leftover'), draft('project-7', 'other', 'Lost'))).toEqual([
    { title: 'The text “How to work here” of Wool', words: 'Ask first', at: { screen: '/project/:project/:page?', parts: { project: 7, page: 'brain' } } },
    { title: 'Something new for the shared brain of Wool', words: 'Leftover', at: { screen: '/project/:project/:page?', parts: { project: 7, page: 'brain' } } },
    { title: 'Something about Wool', words: 'Lost' },
  ])

  // A shared brain line with its project leads there; an older one without a project keeps Copy it.
  expect(said(draft('fact-5', 'text.7', 'Wash cold'), draft('fact-5', 'text.9', 'Gone'), draft('fact-5', 'text', 'Unknown'))).toEqual([
    { title: 'A line of the shared brain of Wool', words: 'Wash cold', at: { screen: '/project/:project/:page?', parts: { project: 7, page: 'brain' } } },
    { title: 'A line of the shared brain', words: 'Gone', at: { screen: '/project/:project/:page?', parts: { project: 9, page: 'brain' } }, isGone: true },
    { title: 'The text of a line of the shared brain', words: 'Unknown' },
  ])

  // Statuses, labels, and notices keep their own place; drafts a page can't show keep Copy it.
  const withLabel = { ...known, labels: [{ id: 4, team: 'TST', group: null, name: 'Bug', color: null, pick_one: false }] }
  expect(keptThings([draft('status-1', 'name', 'Ready'), draft('status-99', 'name', 'Old'), draft('label-4', 'name', 'Fault'), draft('label-99', 'name', 'Gone')]).map((thing) => saidOf(thing, withLabel, begins))).toEqual([
    { title: 'The name of Status todo', words: 'Ready', at: { screen: '/team/:team/settings/:page?', parts: { team: 'TST', page: 'issue-fields' }, choices: { setting: 'team-statuses' } } },
    { title: 'The name of a status', words: 'Old', isGone: true },
    { title: 'The name of Bug', words: 'Fault', at: { screen: '/team/:team/settings/:page?', parts: { team: 'TST', page: 'issue-fields' }, choices: { setting: 'team-labels' } } },
    { title: 'The name of a label', words: 'Gone', isGone: true },
  ])

  expect(said(draft('ask-12', 'answer 12', 'Done'), draft('ask-12', 'other', 'Lost'))).toEqual([
    { title: 'An answer to something that Nonlinear told you', words: 'Done', at: { screen: '/waiting', choices: { open: 'ask-12' } } },
    { title: 'An answer to something that Nonlinear told you', words: 'Lost' },
  ])

  // Issue drafts that the issue page has no place for keep Copy it instead of hiding it behind Go on writing.
  expect(said(
    draft('TST-1', 'touches', 'a.ts'),
    draft('TST-1', 'check 123', 'Looks good'),
    draft('TST-1', 'done_means', 'Line one'),
    draft('TST-1', 'check', 'Without timestamp'),
    draft('TST-1', 'handoff', 'Tried it'),
    draft('TST-1', 'something', 'Other'),
  ).map(({ at }) => at)).toEqual([
    { screen: '/issue/:issue', parts: { issue: 'TST-1' } },
    { screen: '/issue/:issue', parts: { issue: 'TST-1' } },
    undefined,
    undefined,
    undefined,
    undefined,
  ])

  expect(said(
    draft('team-TST', 'view-name', 'Next'),
    draft('project-7', 'view-name', 'Later'),
    draft('saved-2', 'view-name', 'Open'),
    draft('team-TST', 'new-field', JSON.stringify({ name: 'Size', choices: [] })),
  ).map(({ words, at }) => [words, at])).toEqual([
    ['Next', { screen: '/team/:team/issues', parts: { team: 'TST' } }],
    ['Later', { screen: '/project/:project/:page?', parts: { project: 7, page: 'issues' } }],
    ['Open', { screen: '/view/:view', parts: { view: '2' } }],
    ['Size', { screen: '/team/:team/settings/:page?', parts: { team: 'TST', page: 'issue-fields' }, choices: { setting: 'team-fields' } }],
  ])

  // Chat drafts group message text with waiting file picks (without exposing blob hashes) and lead to their own chat.
  const sha = 'a'.repeat(64)
  const picks = formatChatFiles([{ sha, name: 'spec.md', size: 120 }]) ?? ''
  expect(parseChatFiles(picks)).toEqual([{ sha, name: 'spec.md', size: 120 }])
  const quote = JSON.stringify([{ key: '1', path: 'src/a.rs', from: 1, to: 2, code: 'let x = 0;' }])
  expect(said(draft('room-project-8', 'code quotes', quote), draft('room-project-8', 'comment', 'Look here'))).toMatchObject([
    { words: 'Look here\na.rs, lines 1 to 2', isGone: true },
  ])
  expect(said(draft('rule-new', 'words', 'Be brief'), draft('rule-4', 'words', 'Be kind'))).toEqual([
    { title: 'A new rule for agents', words: 'Be brief', at: { screen: '/settings/:page?', parts: { page: 'rules' } } },
    { title: 'Changes to a rule for agents', words: 'Be kind', at: { screen: '/settings/:page?', parts: { page: 'rules' } } },
  ])
  expect(said(draft('TST-1', 'code quotes', quote))[0]).toMatchObject({
    words: 'a.rs, lines 1 to 2', at: { screen: '/rooms', choices: { room: 'TST-1' } },
  })
  expect(said(
    draft('chat-4', 'words', 'Look at this'),
    draft('chat-4', 'picks', picks),
    draft('chat-4', 'code quotes', quote),
    draft('chat-4', 'name', 'Release notes'),
    draft('chat-4', 'instructions', 'Be brief'),
    draft('chat-4', 'line stop', 'End'),
  )).toEqual([
    { title: 'A message in a chat', words: 'Look at this\nspec.md\na.rs, lines 1 to 2', at: { screen: '/chats', choices: { chat: '4' } } },
    { title: 'A new name for a chat', words: 'Release notes', at: { screen: '/chats', choices: { chat: '4' } } },
    { title: 'Instructions for a chat', words: 'Be brief', at: { screen: '/chats', choices: { chat: '4' } } },
    { title: 'A setting in a chat (stop)', words: 'End', at: { screen: '/chats', choices: { chat: '4' } } },
  ])
})

test('a schedule that was begun is said in words, and never as it is kept', () => {
  const schedule = (template: number, turns = ['agent-a', 'agent-b']) => JSON.stringify({ draft: { template, repeat: { every: { week: [1] }, each: 1, at: '09:00' }, first_on: '2027-01-04', due_after_days: 3, turns }, who: 'same', wait: true })
  const was = JSON.stringify({ id: 4, name: 'Weekly check', when: { clock: { template: 2 } } })
  const teams = { ...known, teams: [{ id: 1, prefix: 'TST', name: 'Test' }] as never, templates: [{ id: 2, name: 'Weekly check' }] }
  const words = `Every Monday at ${timeWords('09:00')} · Starts January 4, 2027 · Due 3 days later · Assigned to agent-a · Wait for the previous issue to close`
  const withTemplate = `Template: Weekly check · ${words}`
  const at = { screen: '/team/:team/settings/:page?', parts: { team: 'TST', page: 'automations' } }
  expect(keptThings([
    { ...draft('rules-1-schedule', 'new', schedule(2)), from: 'null' }, { ...draft('rules-1-schedule', '4', schedule(2)), from: was },
    { ...draft('rules-1-schedule', '5', schedule(3)), from: was }, draft('rules-1-schedule', '6', '{}'),
    draft('rules-1-schedule', '7', schedule(2, [])), draft('rules-9-schedule', 'new', schedule(2)),
  ]).map((thing) => saidOf(thing, teams, begins))).toEqual([
    { title: 'New schedule · Test', words: withTemplate, at },
    { title: 'Changes to schedule “Weekly check” · Test', words, at },
    { title: 'Changes to schedule “Weekly check” · Test', words: `Template changed · ${words}`, at },
    { title: 'Schedule changes · Test', words: 'Can’t preview this schedule.', at },
    { title: 'Schedule changes · Test', words: withTemplate.replace('Assigned to agent-a', 'Choose an assignee'), at },
    { title: 'New schedule', words: withTemplate, isGone: true },
  ])
})
