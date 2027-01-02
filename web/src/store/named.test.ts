import { expect, test } from 'vitest'
import type { Op } from '../wire/Op.ts'
import { fewBasics, filing } from './listed.ts'
import { nameOfChange, nameOfKey, nameOfValue } from './named.ts'
import { draftsOf, writtenIn } from './ops.ts'

const basics = {
  ...fewBasics,
  projects: [
    {
      id: 7, team: 'TST', name: 'The window', goal: '', color: null, state: 'active', priority: 0, labels: [],
      lead: null, starts_on: null, due_on: null, health: null, agreement: '', orchestrator: null, shown_name: null,
    },
  ],
}
const name = (op: Op) => nameOfChange(op, basics)
const issue = (id: string, ...fields: ('title' | 'description' | 'priority' | 'estimate')[]) => ({
  what: { issue: id },
  changes: fields.map((field) => ({ field, from: null, to: null })),
})

test('filing, joining labels and the owner’s name have names of their own', () => {
  expect(name(filing)).toBe('A new issue')
  expect(name({ owner: { join_labels: { from: 1, into: 2, seen: null } } })).toBe('Merging labels')
  expect(name({ owner: { call_owner: { name: null } } })).toBe('Your name')
  expect(name({ owner: { set_waits_for_me: { limit: 6 } } })).toBe('The limit on new work')
})

test('what was said about names in folders has a name that tells the two apart', () => {
  expect(name({ window: { answer_name_folder: { id: 3, counts: true } } })).toBe('Your answer about a name in a folder')
  expect(name({ window: { ask_about_folders: { on: false } } })).toBe('Whether you are asked about new folders')
})

test('retiring and bringing back say whom, and an account is one', () => {
  const agent = { family: '', portrait: null, strengths: '', account: null, teams: [], teams_in_trash: [], on_shift: false }
  const all = { ...basics, crew: [{ ...agent, id: 3, name: 'agent-a' }], retired: [{ id: 4, name: 'agent-b', family: '', portrait: null, since: 0, finished: 0 }] }
  expect(nameOfChange({ owner: { trash: [{ kind: 'crew', id: '3' }] } }, all)).toBe('Retiring agent-a')
  expect(nameOfChange({ owner: { put_back: [{ kind: 'crew', id: '4' }] } }, all)).toBe('Reactivating agent-b')
  expect(nameOfChange({ owner: { put_back: [{ kind: 'crew', id: '9' }] } }, all)).toBe('Reactivating a crew member')
  expect(name({ window: { add_account: { label: 'Codex, account 2', program: 'codex', own_key: false, usual: false } } })).toBe('A new account')
})

test('what a change is about, in words', () => {
  expect(name({ owner: { add_team_like: { prefix: 'TSU', name: 'Next', like: 'TST' } } })).toBe('A new team')
  expect(name({ owner: { empty_trash: [{ kind: 'issue', id: 'TST-1', event: 10 }] } })).toBe('Emptying Trash')
  expect(name({ edit: [issue('TST-1', 'priority')] })).toBe('The priority of TST-1')
  expect(name({ edit: [issue('TST-1', 'title', 'description')] })).toBe('The title and the description of TST-1')
  expect(name({ edit: [issue('TST-1', 'title', 'priority', 'estimate')] })).toBe('3 changes to TST-1')
  expect(name({ edit: [issue('TST-1', 'priority'), issue('TST-2', 'priority')] })).toBe('The priority of 2 issues')
  expect(name({ edit: [issue('TST-1', 'priority'), issue('TST-2', 'title')] })).toBe('Changes to 2 issues')
  expect(name({ edit: [{ what: { project: 7 }, changes: [{ field: 'goal', from: '', to: 'x' }] }] })).toBe(
    'The goal of The window',
  )
  expect(name({ edit: [{ what: { project: 8 }, changes: [{ field: 'goal', from: '', to: 'x' }] }] })).toBe(
    'The goal of a project',
  )
  const ofLine = (field: 'text' | 'checked_by' | 'check_again_on') => name({ edit: [{ what: { fact: 4 }, changes: [{ field, from: null, to: null }] }] })
  expect(ofLine('text')).toBe('The text of a line of the shared brain')
  expect(ofLine('checked_by')).toBe('The last check of a line of the shared brain')
  expect(ofLine('check_again_on')).toBe('The day of the next check of a line of the shared brain')
  expect(name({ edit: [{ what: { project: 7 }, changes: [{ field: 'agreement', from: '', to: 'x' }] }] })).toBe('The text “How to work here” of The window')
  expect(name({ learn: { kind: 'rule', text: 'x', source: null, project: 7 } })).toBe('A new line of the shared brain')
  expect(name({ owner: { place: { id: 'TST-3', from: 1, status: 2, after: null, had: null } } })).toBe('The status of TST-3')
  expect(name({ comment: { id: 'TST-1', body: 'x' } })).toBe('A comment on TST-1')
  expect(name({ owner: { move_to_team: { ids: ['TST-1'], team: 'ABC', had: {} } } })).toBe('The move to ABC')
  expect(name({ window: { set_draft: { key: 'draft.TST-1.comment', there: null, value: { from: '', text: 'x' } } } })).toBe(
    'What you began to write for TST-1',
  )
  // A draft that is put away has no words to show, so its name says what it is.
  expect(name({ window: { set_draft: { key: 'draft.TST-1.comment', there: 'x', value: null } } })).toBe(
    'Putting away what you began to write for TST-1',
  )
  expect(name({ edit: [{ what: { issue: 'TST-14' }, changes: [{ field: 'not_stuck', from: false, to: true }] }] })).toBe(
    'The stuck mark of TST-14',
  )
  expect(name({ window: { set_pref: { key: 'look.theme', value: 'indigo' } } })).toBe('One of your settings')
  const ofNew = (part: string, text: string | null) =>
    name({ window: { set_draft: { key: `draft.new-1.${part}`, there: null, value: text === null ? null : { from: '', text } } } })
  expect(['title', 'description', 'done_means', 'picks'].map((part) => ofNew(part, 'x'))).toEqual([
    'The title of a new issue', 'The description of a new issue', 'Requirements for a new issue', 'What you picked for a new issue',
  ])
  expect(ofNew('title', null)).toBe('Putting away the title of a new issue')
})

test('only the new team’s prefix and name are written and kept as drafts', () => {
  const op = { owner: { add_team_like: { prefix: 'TSU', name: 'Next', like: 'TST' } } }
  expect(writtenIn(op)).toEqual([{ key: 'prefix', text: 'TSU' }, { key: 'name', text: 'Next' }])
  expect(draftsOf(op).map(({ name }) => name)).toEqual(['add_team_like.prefix', 'add_team_like.name'])
})

test('whatever somebody wrote is found in a call, and nothing else is', () => {
  const texts = (op: Op) => writtenIn(op).map(({ key, text }) => [nameOfKey(key), text])
  expect(draftsOf({ say: { room: 'everyone', text: 'Keep this', names: ['owner'], answers: null, files: [] } })).toEqual([
    { about: 'room-everyone', name: 'comment', draft: { from: '', text: 'Keep this' } },
  ])
  expect(texts({ owner: { pause: { what: 'all', until: null } } })).toEqual([])
  expect(texts({ owner: { go_on: { what: { account: 'Main' } } } })).toEqual([])
  expect(texts({ owner: { undo_since: { crew: 1, since: 0, before: null, shown: 'abc', also: [] } } })).toEqual([])
  expect(texts({ window: { seen_room: { room: 'everyone', upto: { message: 1 } } } })).toEqual([])
  const look = {
    v: 1, theme: 'fleece', mode: 'mac', rows: 'roomy', icons: 'pencil', fonts: {}, own: {}, on: null, paint: { light: {}, dark: {} },
  } as const
  expect(writtenIn({ owner: { save_look: { name: 'Summer', look } } })).toEqual([{ key: 'name', text: 'Summer' }])
  expect(texts({ owner: { add_font: { sha: 'abc', file_name: 'Letters.ttf' } } })).toEqual([])
  // Nobody wrote any of this: a place for hooks, and the mark of a file.
  expect(texts({ window: { change_hooks: { place: 'codex', does: 'add', seen: 'a1b2' } } })).toEqual([])
  expect(texts({ window: { add_account: { label: 'Codex, account 2', program: 'codex', own_key: false, usual: false } } })).toEqual([['label', 'Codex, account 2']])
  expect(texts({ edit: [issue('TST-1', 'priority')] })).toEqual([])
  expect(
    texts({
      edit: [
        {
          what: { issue: 'TST-1' },
          changes: [
            { field: 'title', from: 'Old', to: 'New' },
            { field: 'done_means', from: [], to: [{ id: 4 }, { text: 'It works' }] },
            { field: 'parent', from: null, to: 'TST-2' },
            { field: 'description', from: 'There', to: '' },
          ],
        },
      ],
    }),
  ).toEqual([
    ['title', 'New'],
    ['requirements under “Done means”', 'It works'],
  ])
  expect(texts({ comment: { id: 'TST-1', body: 'A long thought' } })).toEqual([['text', 'A long thought']])
  expect(texts({ owner: { end_claim: { id: 'TST-1', move_to: null, had: { crew: 'agent-a', since: 1 } } } })).toEqual([])
  // The two issues of a tie are IDs, and nobody wrote them.
  expect(texts({ relate: { from: 'TST-1', kind: 'blocks', to: 'TST-2' } })).toEqual([])
  expect(texts({ owner: { place: { id: 'TST-3', from: 1, status: 2, after: 'TST-4', had: null } } })).toEqual([])
  expect(texts({ window: { set_pref: { key: 'look.theme', value: 'indigo' } } })).toEqual([])
  // What says which thing is meant, or that somebody has seen a question, is nobody's words.
  expect(texts({ owner: { undo: { event: 5, anyway: 'a1b2c3' } } })).toEqual([])
  expect(texts({ owner: { trash: [{ kind: 'issue', id: 'TST-1', held_by: { crew: 'agent-a', since: 1 } }] } })).toEqual([])
  expect(texts({ owner: { join_labels: { from: 1, into: 2, seen: 'a1b2' } } })).toEqual([])
  expect(texts({ owner: { put_back: [{ kind: 'label', id: '7' }] } })).toEqual([])
  expect(texts({ owner: { empty_trash: [{ kind: 'issue', id: 'TST-1', event: 5 }] } })).toEqual([])
  // One issue with what it waits for: its changes are found as those of an edit are.
  const withTies = { edit_issue: { id: 'TST-1', changes: [{ field: 'title' as const, from: 'Old', to: 'New' }], blocked_by: ['TST-2'], not_blocked_by: [] } }
  for (const key of ['related', 'not_related', 'duplicate', 'not_duplicate']) {
    expect(texts({ edit_issue: { ...withTies.edit_issue, changes: [], [key]: ['TST-3'] } })).toEqual([])
  }
  expect(texts(withTies)).toEqual([['title', 'New']])
  expect(texts({ window: { set_draft: { key: 'draft.TST-1.comment', there: null, value: { from: 'a', text: 'b' } } } })).toEqual([
    ['text', 'b'],
  ])
  expect(texts({ create: filing.owner.file_issue })).toEqual(texts(filing))
  expect(texts(filing)).toEqual([
    ['title', 'A title'],
    ['description', 'More'],
    ['list of labels', 'Database'],
    ['requirements under “Done means”', 'One'],
    ['requirements under “Done means”', 'Two'],
  ])
  expect(
    texts({ ask: { issue: 'TST-1', question: 'Which?', choices: ['This', 'That'], pick: 'This', reason: null, meanwhile: null } }),
  ).toEqual([['question', 'Which?'], ['choices', 'This'], ['choices', 'That'], ['pick', 'This']])
})

test('a value as a person calls it', () => {
  const value = (field: Parameters<typeof nameOfValue>[0], it: Parameters<typeof nameOfValue>[1]) =>
    nameOfValue(field, it, basics, '2026-12-26')
  expect(value('priority', 2)).toBe('High')
  expect(value('status', 2)).toBe('Status progress')
  expect(value('status', { status: 2, had: { crew: 'agent-a', since: 1 } })).toBe('Status progress')
  expect(value('status', 99)).toBeUndefined()
  expect(value('project', 7)).toBe('The window')
  expect(value('project', null)).toBe('none')
  expect(value('cycles', null)).toBe('off')
  expect(value('cycles', { weeks: 2, weekday: 1, ahead: 3, carry: false })).toContain('Monday')
  expect(value('estimate', 3)).toBe('3')
  expect(value('due_on', '2026-12-28')).toMatch(/28/)
  expect(value('hidden', true)).toBe('yes')
  expect(value('area', 'server')).toBe('server')
  expect(value('area', '')).toBe('none')
  expect(value('pick_one', { issues: 2, projects: 0 })).toBeUndefined()
  // One line of who checks an agent's work: its place, if it isn't the team's own, and the choice.
  expect(value('who_checks', { project: null, type: null, issues: 'owner', pulls: null })).toBe('Only me')
  expect(value('who_checks', { project: 7, type: null, issues: 'nobody', pulls: null })).toBe('The window: No review')
  expect(value('who_checks', { project: 7, type: 'docs', issues: null, pulls: null })).toBe('docs in The window: no line')
  expect(value('who_checks', null)).toBeUndefined()
})

test('a change to who checks is named by its team', () => {
  const line = { project: null, type: null, issues: 'owner', pulls: null }
  const op: Op = { edit: [{ what: { team: 'TST' }, changes: [{ field: 'who_checks', from: { ...line, issues: 'other_kind' }, to: line }] }] }
  expect(name(op)).toBe('The choice of who checks of Test')
})

test('a question, a reported answer and a check are named even after they go', () => {
  expect(name({ owner: { answer: { ask: 7, answer: 'Yes' } } })).toBe('Your answer to question 7')
  expect(name({ owner: { reject_report: { ask: 8 } } })).toBe('Disputing the relayed answer to question 8')
  expect(name({ check: { id: 'TST-1', pass: false, text: 'Again' } })).toBe('The check of TST-1')
})

test('the two issues of a tie, the proof line and a change of hooks have names', () => {
  const tie = { from: 'TST-1', to: 'TST-2', kind: 'blocks' }
  expect(name({ relate: tie })).toBe('Linking TST-1 and TST-2')
  expect(name({ unrelate: tie })).toBe('Removing the link between TST-1 and TST-2')
  expect(name({ prove: { id: 'TST-1', line: 2, text: 'Done', attachment: null } })).toBe('Proof for requirement 2 of TST-1')
  expect(name({ window: { change_hooks: { place: 'one', does: 'add', seen: 'a' } } })).toBe('Enabling activity updates')
})

test('an unknown call name inherited from Object.prototype falls back to a plain name', () => {
  expect(name({ toString: {} } as unknown as Op)).toBe('A change')
  expect(name({ constructor: { id: 'TST-1' } } as unknown as Op)).toBe('A change to TST-1')
})

test('nameOfKey ignores names inherited from Object.prototype', () => {
  expect(nameOfKey('toString')).toBe('toString')
  expect(nameOfKey('constructor')).toBe('constructor')
  expect(nameOfKey('valueOf')).toBe('valueOf')
  expect(nameOfKey('__proto__')).toBe('  proto  ')
  expect(nameOfKey('done_means')).toBe('requirements under “Done means”')
})
