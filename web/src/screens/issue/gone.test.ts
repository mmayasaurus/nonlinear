import { expect, test } from 'vitest'
import type { AskView } from '../../wire/AskView.ts'
import type { CommentView } from '../../wire/CommentView.ts'
import type { DoneMeans } from '../../wire/DoneMeans.ts'
import { WHY } from '../triage/sort.ts'
import { goneFrom } from './gone.ts'

const line = (id: number, metAt: number | null): DoneMeans => ({ id, text: 'It works', met_at: metAt, proof: null, by: null, attachment: null, gone_file: null })
const ask = (id: number, answer: string | null): AskView => ({
  id, issue: 'TST-1', crew: 'agent-a', question: 'Which one?', choices: [], pick: null, reason: null, meanwhile: null,
  asked_at: 1, answer, answered_at: answer === null ? null : 2, reported_by: null, reopened_at: null, closed_itself: false,
})
const comment: CommentView = { id: 7, author_is_person: false, check_mark: null, author: 'owner', kind: 'comment', body: 'Fine', outside: false, at: 1, attachment: null, gone_file: null }
const issue = { done_means: [line(1, null), line(2, 5)], comments: [comment], asks: [ask(3, null), ask(4, 'Yes')] }

test('a draft whose place is on the page has gone nowhere', () => {
  for (const name of [WHY, 'title', 'description', 'comment', 'touches', 'new line', 'new line 2', 'line 1', 'line 2', 'tick 1', 'comment 7', 'answer 3', 'check 900', 'send back 900']) {
    expect(goneFrom(issue, 900, name), name).toBeNull()
  }
})

test('a draft whose place has gone says where it was written', () => {
  expect(goneFrom({ ...issue, status_kind: 'backlog' }, 900, WHY)).toBe('why you wanted to decline this issue')
  expect(goneFrom(issue, 900, 'review note thread-1')).not.toBeNull()
  expect(goneFrom(issue, 900, 'review note for thread-1')).toBeNull()
  expect(goneFrom(issue, 900, 'line 9')).toBe('in a line of Done means that was taken away since')
  expect(goneFrom(issue, 900, 'tick 9')).toBe('what you saw, for a line of Done means that was taken away since')
  expect(goneFrom(issue, 900, 'tick 2')).toBe('what you saw, for a line of Done means that was shown since')
  expect(goneFrom(issue, 900, 'comment 8')).toBe('in a comment that’s now in Trash')
  expect(goneFrom(issue, 900, 'answer 4')).toBe('an answer to a question that is answered now')
  expect(goneFrom(issue, 900, 'answer 5')).toBe('an answer to a question that is answered now')
})

test('words about one check never stand at the next, and not when nothing is checked', () => {
  expect(goneFrom(issue, 901, 'check 900')).toBe('what you saw, about a check that is over')
  expect(goneFrom(issue, 901, 'send back 900')).toBe('what is missing, about a check that is over')
  expect(goneFrom(issue, null, 'check 900')).toBe('what you saw, about a check that is over')
})

test('the place of a field that somebody added is gone once the issue has no such field', () => {
  expect(goneFrom(issue, 900, 'own 5', { fields: [{ id: 4 }, { id: 5 }] })).toBeNull()
  expect(goneFrom(issue, 900, 'own 5', { fields: [{ id: 4 }] })).toBe('in a field no longer available on this issue')
  // Nobody knows yet which fields there are.
  expect(goneFrom(issue, 900, 'own 5')).toBeNull()
})

test('both the estimate and the reason of a vote that is over are found', () => {
  expect(goneFrom(issue, null, 'vote 3 why', { vote: 3 })).toBeNull()
  expect(goneFrom(issue, null, 'vote 3 size', { vote: 3 })).toBeNull()
  expect(goneFrom(issue, null, 'vote 3 why', { vote: null })).toBe('your reason for an estimate in a vote that’s no longer open')
  expect(goneFrom(issue, null, 'vote 3 size', { vote: null })).toBe('your estimate in a vote that’s no longer open')
  expect(goneFrom(issue, null, 'vote 3 size', { vote: 4 })).toBe('your estimate in a vote that’s no longer open')
  // Nobody knows yet whether it runs.
  expect(goneFrom(issue, null, 'vote 3 size')).toBeNull()
})
