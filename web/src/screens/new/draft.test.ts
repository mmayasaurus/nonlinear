import { expect, test } from 'vitest'
import type { LabelView } from '../../wire/LabelView.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { emptyDraft, intoTeam, isEmpty, oneLine, toNewIssue, type IssueDraft } from './draft.ts'

const status = (id: number, kind: string) => ({ id, name: kind, kind, hidden: false })
const team = (id: number, prefix: string, statuses: TeamView['statuses']): TeamView => ({
  id, prefix, name: prefix, statuses, proof_rules: {}, agents_check: true, repos: [],
})
const label = (id: number, of: string | null, group: string | null = null): LabelView => ({
  id, team: of, group, pick_one: false, name: `label ${String(id)}`, color: null,
})
const teams = [team(1, 'TST', [status(10, 'backlog'), status(11, 'todo')]), team(2, 'WEB', [status(20, 'todo'), status(21, 'backlog')])]
const labels = [label(1, null), label(2, 'TST'), label(3, 'TST', 'Size')]
const full: IssueDraft = {
  id: 'a', team: 'TST', title: ' Say who has it ', description: 'More\n\nwords', project: 7, status: 10, priority: 2,
  doneMeans: [{ id: '1', text: ' It is said ' }, { id: '2', text: '  ' }],
  labels: [1, 2], owners: ['agent-a'], dueOn: '2026-12-31', files: [{ sha: 'abc', name: 'a.csv' }],
}

test('in another team everything that was typed stays, and only what that team doesn’t have goes', () => {
  const moved = intoTeam(full, 'WEB', { teams, labels })
  expect(moved).toEqual({ ...full, team: 'WEB', project: null, status: 21, labels: [1] })
  expect(intoTeam(full, 'TST', { teams, labels })).toBe(full)
})

test('a draft is empty only if nobody wrote or attached anything', () => {
  const none = emptyDraft('b', { team: 'TST', project: 7 })
  expect(isEmpty(none)).toBe(true)
  expect(none.project).toBe(7)
  // What was only picked is picked again in a moment. A single letter counts.
  expect(isEmpty({ ...none, priority: 1 })).toBe(true)
  expect(isEmpty({ ...none, title: 'a' })).toBe(false)
  expect(isEmpty({ ...none, description: 'a' })).toBe(false)
  expect(isEmpty({ ...none, doneMeans: [{ id: '1', text: '' }] })).toBe(true)
  expect(isEmpty({ ...none, doneMeans: [{ id: '1', text: 'a' }] })).toBe(false)
  expect(isEmpty({ ...none, files: full.files })).toBe(false)
})

test('the server gets the words without the spaces around them, and labels by their names', () => {
  expect(toNewIssue({ ...full, labels: [1, 3] }, labels)).toEqual({
    team: 'TST', title: 'Say who has it', description: 'More\n\nwords', kind: null, area: null, priority: 2, project: 7,
    parent: null, labels: ['label 1', 'Size › label 3'], done_means: ['It is said'], touches: [], outside: false,
  })
})

test('a title is one line, whatever is pasted', () => {
  expect(oneLine('Two\nlines')).toBe('Two lines')
  expect(oneLine('Two \r\n lines\n')).toBe('Two lines ')
  expect(oneLine('one ')).toBe('one ')
})
