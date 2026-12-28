import { expect, test } from 'vitest'
import type { AskView } from '../../wire/AskView.ts'
import type { CommentView } from '../../wire/CommentView.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import { choiceOf, countWaiting, finished, isPick, noticeOf, sortWaiting, waitingSince } from './sort.ts'

const ask = (id: number, more: Partial<AskView> = {}): AskView => ({
  id, issue: 'TST-1', crew: 'agent-a', question: 'Which one?', choices: [], pick: null, reason: null, meanwhile: null,
  asked_at: id, answer: null, answered_at: null, reported_by: null, reopened_at: null, ...more,
})
const said = (kind: string, at: number): CommentView => ({ id: at, author: 'agent-b', kind, body: `At ${String(at)}`, outside: false, at, attachment: null })
// Only what is looked at here.
const issue = (id: string, comments: CommentView[]) => ({ id, comments, updated_at: 99 }) as unknown as IssueView

const open = ask(1)
const newer = ask(2)
const passedOn = ask(3, { answer: 'Yes', answered_at: 7, reported_by: 'agent-a' })
const answered = ask(4, { answer: 'No', answered_at: 8 })
const notice = ask(5, { issue: null, crew: null })
const itself = ask(6, { issue: null, crew: null, answer: 'This works again.', answered_at: 9 })
const all = [open, passedOn, itself, answered, notice, newer]
const checks = [issue('TST-6', [said('resolution', 20)]), issue('TST-7', [said('resolution', 30)])]

const keys = (things: { key: string }[]) => things.map(({ key }) => key)

test('everything is where it belongs, the newest first', () => {
  const sorted = sortWaiting(all, checks)
  expect(keys(sorted.notice)).toEqual(['ask-5'])
  expect(keys(sorted.question)).toEqual(['ask-2', 'ask-1'])
  expect(keys(sorted.check)).toEqual(['check-TST-7', 'check-TST-6'])
  expect(keys(sorted.said)).toEqual(['ask-3'])
  expect(keys(sorted.over)).toEqual(['ask-6', 'ask-4'])
})

test('the number leaves out what needs no answer', () => {
  expect(countWaiting(all, checks)).toBe(5)
  expect(countWaiting([passedOn, answered, itself], [])).toBe(0)
  expect(waitingSince(all, checks)).toBe(1)
  expect(waitingSince([passedOn], [])).toBeUndefined()
})

test('who finished an issue is whoever said so last, and what a check or a proof left is no finish', () => {
  // Finished, accepted by the owner, opened again, shown, and finished once more.
  const again = issue('TST-6', [said('resolution', 20), said('proof', 30), said('proof', 35), said('resolution', 40), said('comment', 50)])
  expect(finished(again)).toEqual({ by: 'agent-b', said: 'At 40', at: 40, outside: false })
  // What the owner's Accept left behind says nothing about the work that waits now.
  expect(finished(issue('TST-6', [said('proof', 30)]))).toEqual({ by: null, said: '', at: 99, outside: false })
  expect(finished(issue('TST-6', []))).toEqual({ by: null, said: '', at: 99, outside: false })
})

test('a choice is answered with its first line only', () => {
  expect(choiceOf('Keep them\nFor a day.\nThen gone.')).toEqual({ answer: 'Keep them', explained: 'For a day.\nThen gone.' })
  expect(choiceOf(' Thin ')).toEqual({ answer: 'Thin', explained: '' })
  expect(isPick('Keep them\nFor a day.', 'Keep them')).toBe(true)
  expect(isPick('Keep them\nFor a day.', 'Keep them\nFor two days.')).toBe(true)
  expect(isPick('Keep them', 'Keep')).toBe(false)
  expect(isPick('Keep them', null)).toBe(false)
})

test('a notice is what happened, and then what to do', () => {
  expect(noticeOf('It failed. Free up some space. Then wait.')).toEqual({ what: 'It failed', advice: 'Free up some space. Then wait.' })
  expect(noticeOf('Version 1.2 is broken.')).toEqual({ what: 'Version 1.2 is broken', advice: '' })
})
