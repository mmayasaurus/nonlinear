import { expect, test } from 'vitest'
import { calledInTrash, heldInWords, keyOf, type Holds, type TrashItem } from './thrown.ts'

const nothing: Holds = {
  open_issues: 0, finished_issues: 0, projects: 0, labels: 0, files: 0, versions: 0, comments: 0, facts: 0,
}
const item = (more: Partial<TrashItem>, holds: Partial<Holds> = {}): TrashItem => ({
  kind: 'issue', id: 'TST-16', title: 'A title', by: 'owner', at: 1, on: null, author: null, fact: null, project: null,
  outside: false, ...more, holds: { ...nothing, ...holds },
})

test('each kind says what it is, and what goes with it', () => {
  expect(heldInWords(item({}, { files: 2, comments: 14 }))).toBe('Issue with 2 files and 14 comments')
  expect(heldInWords(item({}))).toBe('Issue')
  expect(heldInWords(item({ kind: 'file', on: 'TST-14' }, { versions: 3 }))).toBe('File on TST-14, 3 versions')
  expect(heldInWords(item({ kind: 'file', on: 'TST-14' }, { versions: 1 }))).toBe('File on TST-14')
  expect(heldInWords(item({ kind: 'comment', on: 'TST-21', author: 'owner' }))).toBe('Comment on TST-21, by you')
  expect(heldInWords(item({ kind: 'label' }, { open_issues: 4, finished_issues: 2 }))).toBe('Label on 6 issues')
  expect(heldInWords(item({ kind: 'label' }))).toBe('Label that nothing has')
  expect(heldInWords(item({ kind: 'project' }, { open_issues: 1 }))).toBe('Project with 1 issue')
  expect(heldInWords(item({ kind: 'team' }, { projects: 2, open_issues: 9, labels: 3, facts: 1 }))).toBe(
    'Team with 2 projects, 9 issues, 3 labels and 1 entry of the shared brain',
  )
  expect(heldInWords(item({ kind: 'fact', fact: 'learned', author: 'agent-b' }))).toBe(
    'Learned by agent-b, in the shared brain',
  )
  expect(heldInWords(item({ kind: 'fact', fact: 'rule', project: 'Phone app' }))).toBe(
    'Rule, in the shared brain of Phone app',
  )
})

test('an issue is called by its ID too, and a comment stands in quotes', () => {
  expect(calledInTrash(item({}))).toBe('TST-16, A title')
  expect(calledInTrash(item({ kind: 'comment', id: '7' }))).toBe('“A title”')
  expect(calledInTrash(item({ kind: 'label', id: '7' }))).toBe('A title')
})

test('what was put back and thrown away again is another thing', () => {
  expect(keyOf(item({ at: 1 }))).not.toBe(keyOf(item({ at: 2 })))
})
