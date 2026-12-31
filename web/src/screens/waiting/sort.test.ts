import { expect, test } from 'vitest'
import type { AskView } from '../../wire/AskView.ts'
import type { CommentView } from '../../wire/CommentView.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import { checkedSince } from '../issue/issue-page.tsx'
import { countWaiting, finished, nextWaiting, noticeOf, saidNothing, sortWaiting, visibleWaiting, waitingSince, whoWrote } from './sort.ts'

const ask = (id: number, more: Partial<AskView> = {}): AskView => ({
  id, issue: 'TST-1', crew: 'agent-a', question: 'Which one?', choices: [], pick: null, reason: null, meanwhile: null,
  asked_at: id, answer: null, answered_at: null, reported_by: null, reopened_at: null, closed_itself: false, ...more,
})
const said = (kind: string, at: number): CommentView => ({ id: at, author_is_person: false, check_mark: null, author: 'agent-b', kind, body: `At ${String(at)}`, outside: false, at, attachment: null, gone_file: null })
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
  // A check belongs to the agent who finished it. The next item must stay inside the filter.
  const filtered = visibleWaiting(all, checks, { agent: 'agent-b' }, () => undefined)
  expect(nextWaiting([...filtered.question, ...filtered.check], 'check-TST-6')).toBe('check-TST-7')
  expect(filtered.question).toHaveLength(0)
})

test('a question about a folder is to be answered, and no trouble of Nonlinear’s', () => {
  const its = (counts: boolean | null) => ({ id: 1, folder: '/work/new', repo: null, name: 'agent-a', counts, ask: 8, asked_at: 8, answered_at: null })
  const about = (counts: boolean | null, more: Partial<AskView> = {}) => ask(8, { issue: null, crew: null, folder: its(counts), ...more })
  const kinds = (one: AskView) => Object.entries(sortWaiting([one], [])).flatMap(([kind, things]) => (things.length > 0 ? [kind] : []))
  expect(kinds(about(null))).toEqual(['question'])
  expect(countWaiting([about(null)], [])).toBe(1)
  expect(kinds(about(true, { answer: 'Yes, that is them', answered_at: 9 }))).toEqual(['over'])
  // The owner turned such questions off, and it closed without an answer.
  expect(kinds(about(null, { answer: 'This no longer applies.', answered_at: 9 }))).toEqual(['over'])
  // The server says it like this of every other question.
  expect(kinds({ ...notice, folder: null })).toEqual(['notice'])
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
  expect(finished(again)).toEqual({ by: 'agent-b', said: 'At 40', at: 40, finishedAt: 40, outside: false })
  // What the owner's Accept left behind says nothing about the work that waits now.
  expect(finished(issue('TST-6', [said('proof', 30)]))).toEqual({ by: null, said: '', at: 99, finishedAt: 0, outside: false })
  expect(finished(issue('TST-6', []))).toEqual({ by: null, said: '', at: 99, finishedAt: 0, outside: false })
})

test('a notice is what happened, and then what to do', () => {
  expect(noticeOf('It failed. Free up some space. Then wait.')).toEqual({ what: 'It failed', advice: 'Free up some space. Then wait.' })
  expect(noticeOf('Version 1.2 is broken.')).toEqual({ what: 'Version 1.2 is broken', advice: '' })
  expect(noticeOf("There's a file that couldn't be read: Captain's list.md.").what).toBe("There’s a file that couldn’t be read: Captain's list.md")
})

test('an agent that passes on an answer without saying it has passed on nothing', () => {
  // What the core writes down when `non ask answered` has no words.
  expect(saidNothing(ask(7, { answer: 'Answered in chat', answered_at: 9, reported_by: 'agent-a' }))).toBe(true)
  expect(saidNothing(passedOn)).toBe(false)
  // The owner may say the same words themselves.
  expect(saidNothing(ask(7, { answer: 'Answered in chat', answered_at: 9 }))).toBe(false)
})

test('after an answer the next one that waits comes: the one below, else the nearest above', () => {
  const sorted = sortWaiting(all, checks)
  const order = [...sorted.notice, ...sorted.question, ...sorted.check, ...sorted.said, ...sorted.over]
  expect(nextWaiting(order, 'ask-2')).toBe('ask-1')
  // Below the last check stands only what needs no answer.
  expect(nextWaiting(order, 'check-TST-6')).toBe('check-TST-7')
  // An answered one is among those that are over by then, at the end.
  expect(nextWaiting(order, 'ask-4')).toBe('check-TST-6')
  expect(nextWaiting(sorted.over, 'ask-4')).toBeUndefined()
})

test('a check begun by hand has the same draft on its issue and under Waiting on you', () => {
  const manual = { ...issue('TST-6', []), created_at: 10 }
  expect(checkedSince(manual)).toBe(finished(manual).finishedAt)
})

test('a check whose issue says nothing about its finish keeps one name, whatever else changes on the issue', () => {
  // The words of a check go by `finishedAt`. If that moved with every change, they would
  // leave their field while somebody writes.
  const [before, after] = [issue('TST-6', []), { ...issue('TST-6', []), updated_at: 120 }]
  expect(finished(before).finishedAt).toBe(finished(after).finishedAt)
  expect(finished(after).at).toBe(120)
  expect(finished(issue('TST-6', [said('resolution', 40)])).finishedAt).toBe(40)
})

test('who wrote a line is whoever filed the issue, unless the line says otherwise', () => {
  const lines = (created_by: string, wrote: (string | null | undefined)[], outside = false) => {
    const done_means = wrote.map((written_by, id) => ({
      id, text: 'It works', met_at: null, proof: null, by: null, attachment: null, gone_file: null, ...(written_by !== undefined && { written_by }),
    }))
    const { all, of } = whoWrote({ done_means, created_by, outside })
    return { all, each: done_means.map(of) }
  }
  const [none, a, b] = [undefined, 'agent-a', 'agent-b']
  // The owner filed it. An agent wrote one line anew, and that is the one that nobody may miss.
  expect(lines('owner', [none, null, a])).toEqual({ all: none, each: [none, none, a] })
  expect(lines('owner', [none, null])).toEqual({ all: none, each: [none, none] })
  // An agent filed it, and the owner wrote the second line.
  expect(lines('agent-a', [none, 'owner', 'agent-b'])).toEqual({ all: none, each: [a, none, b] })
  expect(lines('agent-a', [none, a])).toEqual({ all: a, each: [none, none] })
  expect(lines('owner', [a, a])).toEqual({ all: a, each: [none, none] })
  // What came in from outside says so of all its words.
  expect(lines('agent-a', [none, b], true)).toEqual({ all: none, each: [none, none] })
  expect(lines('agent-a', [])).toEqual({ all: none, each: [] })
})
