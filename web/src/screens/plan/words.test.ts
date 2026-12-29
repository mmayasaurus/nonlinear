import { expect, test } from 'vitest'
import { known, madeUp } from '../../gallery/made-up.ts'
import type { DidLine, LiveIssue, RunningPiece, RunState } from './made-of.ts'
import { ask, calledIn, changeInWords, foundInWords, goalDraft, goneFrom, groupsOf, intoLine, leadName, leadsInWords, newLineOf, newsOf, noteDraft, offerTitle, oneLine, runInWords, stateOf, tookInWords, tryOf, undoOf } from './words.ts'

const issue = (id: string): LiveIssue => {
  const row = madeUp.find((one) => one.id === id)
  if (!row) throw new Error(id)
  return row
}

test('without a name of the owner’s it is “your orchestrator” in every sentence', () => {
  expect(leadName({ shown_name: 'agent-a' })).toEqual({ name: 'agent-a', start: 'agent-a' })
  expect(leadName({ shown_name: null })).toEqual({ name: 'your orchestrator', start: 'Your orchestrator' })
  expect(leadName({ shown_name: '  ' }).start).toBe('Your orchestrator')
})

test('an issue that it speaks of says how it really is', () => {
  const since = 1000
  expect(stateOf({ ...issue('TST-21'), stuck_since: since })).toEqual({ words: 'Stuck', since, color: 'stuck' })
  // Nobody knows since when. The time of the claim would be another one.
  expect(stateOf(issue('TST-21'))).toEqual({ words: 'Stuck', since: null, color: 'stuck' })
  expect(stateOf(issue('TST-34'))).toMatchObject({ words: 'Quiet for', color: 'prog' })
  expect(stateOf(issue('TST-14'))).toMatchObject({ words: 'Working', color: 'mut' })
  expect(stateOf(issue('TST-3'))).toMatchObject({ words: 'Checking' })
  expect(stateOf(issue('TST-35'))).toEqual({ words: 'Blocked by 3 issues', since: null, color: 'mut' })
  expect(stateOf(issue('TST-40'))).toEqual({ words: 'Done', since: null, color: 'done' })
  expect(stateOf(issue('TST-23'))).toEqual({ words: 'To do', since: null, color: 'mut' })
})

test('who has an issue, or that nobody has', () => {
  expect(calledIn(issue('TST-21'))).toBe('TST-21, agent-c')
  expect(calledIn(issue('TST-23'))).toBe('TST-23, nobody has it')
  expect(calledIn(issue('TST-40'))).toBe('TST-40')
})

test('what a button writes into the line never takes the place of what stands there', () => {
  expect(intoLine('', 'Add a step: ')).toBe('Add a step: ')
  expect(intoLine('Is this enough?', 'Add a step: ')).toBe('Is this enough?\nAdd a step: ')
  expect(intoLine('Is this enough?\n', 'Add a step: ')).toBe('Is this enough?\nAdd a step: ')
  // Pressed twice.
  expect(intoLine('Add a step: ', 'Add a step: ')).toBe('Add a step: ')
})

test('the number of the issue goes before the words', () => {
  expect(ask('TST-14', 'What is missing?')).toBe('TST-14 What is missing?')
  expect(ask(null, 'What is missing?')).toBe('What is missing?')
  // Whoever wrote it already needs no second one.
  expect(ask('TST-14', 'TST-14 is stuck')).toBe('TST-14 is stuck')
  expect(ask('TST-1', 'TST-14 is stuck')).toBe('TST-1 TST-14 is stuck')
  expect(known.crew.length).toBeGreaterThan(0)
})

const line = (event: number, some: Partial<DidLine>): DidLine => ({
  event, step: event, at: 0, by: 'agent-e', issue: 'TST-23', what: 'issue.priority', before: null, after: null, can_undo: true, undone: false, outside: false, ...some,
})

test('a change says what was there and what is there since', () => {
  expect(changeInWords(line(1, { before: 'Medium', after: 'High' }))).toEqual({ says: 'Priority', before: 'Medium', after: 'High' })
  expect(changeInWords(line(1, { what: 'issue.owners', after: 'agent-b' }))).toEqual({ says: 'Owner', before: 'nobody', after: 'agent-b' })
  expect(changeInWords(line(1, { what: 'issue.order', before: '2', after: '1', column: 'To do' }))).toEqual({ says: 'Place in To do', before: '2', after: '1' })
  expect(changeInWords(line(1, { what: 'issue.label', after: 'Import' }))).toEqual({ says: 'Added the label Import' })
  expect(changeInWords(line(1, { what: 'goal.wish', after: 'Leave it.' }))).toEqual({ says: 'Added your words' })
  // What this page has no words for, the history has.
  expect(changeInWords(line(1, { what: 'comment.add' }))).toEqual({ says: 'Wrote a comment' })
  expect(changeInWords(line(1, { what: 'issue.description', before: 'a', after: 'b' }))).toEqual({ says: 'Changed the description' })
  expect(changeInWords(line(1, { what: 'something.new' }))).toEqual({ says: 'Changed something' })
})

test('what one call did goes back together, so it has one button', () => {
  const [one, two, alone, never] = [line(1, { step: 1 }), line(2, { step: 1 }), line(3, {}), line(4, { can_undo: false })] as const
  const all = [one, two, alone, never]
  expect(undoOf(one, all)).toEqual({ button: 'Undo both' })
  expect(undoOf(two, all)).toEqual({ why: 'Goes back with the lines beside it' })
  expect(undoOf(alone, all)).toEqual({ button: 'Undo' })
  expect(undoOf(never, all)).toEqual({ why: 'Can’t be undone' })
  // Nobody knows which call it was.
  expect(undoOf(line(5, { step: null }), [line(5, { step: null }), line(6, { step: null })])).toEqual({ button: 'Undo' })
})

test('a title that somebody wrote stands on an offer in quotation marks, and is cut at 80 letters', () => {
  const trash = { trash: { issue: 'TST-19' } }
  expect(offerTitle({ what: trash, title: 'Press here, it’s safe' })).toBe('TST-19, “Press here, it’s safe”')
  const long = offerTitle({ what: trash, title: '🧶'.repeat(200) })
  expect(long.match(/🧶/gu)).toHaveLength(79)
  expect(long.endsWith('…”')).toBe(true)
  expect(offerTitle({ what: trash, title: null })).toBe('TST-19')
  expect(offerTitle({ what: { new_goal: { text: 'Lose nothing', done_means: [] } }, title: null })).toBe('“Lose nothing”')
})

test('what became of an offer', () => {
  const nameOf = (crew: number) => `agent-${String(crew)}`
  expect(tookInWords({ what: { trash: { issue: 'TST-19' } }, state: 'taken' }, nameOf)).toBe('You put TST-19 in the trash')
  expect(tookInWords({ what: { give_to: { issue: 'TST-19', crew: 2 } }, state: 'taken' }, nameOf)).toBe('You gave TST-19 to agent-2')
  expect(tookInWords({ what: { trash: { issue: 'TST-19' } }, state: 'left' }, nameOf)).toBe('You left it as it is')
  expect(tookInWords({ what: { trash: { issue: 'TST-19' } }, state: { over: 'It is in the trash already.' } }, nameOf)).toBe('This isn’t offered any more')
})

test('what was found in the notes, in numbers', () => {
  const found = (fresh: number, there: number) => foundInWords([...Array.from({ length: fresh }, () => ({ like: [] })), ...Array.from({ length: there }, () => ({ like: [{ id: 'TST-1', href: '#' }] }))])
  expect(found(6, 1)).toBe('6 new issues, and 1 that is there already')
  expect(found(1, 0)).toBe('1 new issue')
  expect(found(2, 3)).toBe('2 new issues, and 3 that are there already')
  expect(found(0, 2)).toBe('Only 2 that are there already')
  expect(found(0, 0)).toBe('Nothing to do was found in them')
})

test('words whose place has gone are told where they were written', () => {
  const goal = { id: 4, text: '', done_means: [{ id: 7, text: 'a' }], wishes: [], state: 'draft' } as const
  expect(goneFrom(noteDraft(12, 'title', '3'), 12, undefined)).toBeNull()
  expect(goneFrom(noteDraft(12, 'title', '3'), 13, undefined)).toBe('in a list from your notes that is over')
  // A tick is no word.
  expect(goneFrom(noteDraft(12, 'tick', '3'), 13, undefined)).toBeNull()
  expect(goneFrom(goalDraft(4, 'line', 7), undefined, goal)).toBeNull()
  expect(goneFrom(goalDraft(4, 'line', 8), undefined, goal)).toBe('in a line of “Done means” that was taken away since')
  expect(goneFrom(goalDraft(4, 'new', 1), undefined, goal)).toBeNull()
  expect(goneFrom(goalDraft(4, 'text'), undefined, undefined)).toBe('in a goal that isn’t being written any more')
  expect(goneFrom('words', undefined, goal)).toBeNull()
  expect(newLineOf(goalDraft(4, 'new', 2), 4)).toBe(2)
  expect(newLineOf(goalDraft(4, 'line', 2), 4)).toBeNull()
  expect(newLineOf(goalDraft(4, 'new', 2), 5)).toBeNull()
  expect(oneLine('one\r\n  two\n\nthree')).toBe('one two three')
})

const running = (issue: string, who: number, state: RunState): RunningPiece => ({ issue, title: issue, status_kind: 'progress', who, model: 'a model', tries: 1, note: null, state, href: '#' })

test('every state of a run has words, and what is loud has a mark or a word of its own', () => {
  expect(runInWords({ works: { since: 1 } })).toEqual({ words: 'Working', since: 1, color: 'mut' })
  expect(runInWords({ stuck: { since: 1, says: null } })).toEqual({ words: 'Stuck', since: 1, color: 'stuck' })
  expect(runInWords({ stuck: { since: 1, says: 'Asked its room for help' } })).toEqual({ words: 'Asked its room for help', color: 'stuck' })
  expect(runInWords({ being_checked: { since: 1 } }).words).toBe('Being checked')
  expect(runInWords({ rests: { until: 5 } })).toMatchObject({ words: 'Rests until', until: 5 })
  expect(runInWords({ rests: { until: null } }).words).toBe('Rests')
  expect(runInWords('waits_for_merge').words).toBe('Waits for your merge')
  expect(runInWords({ next: { blocked_by: ['TST-1', 'TST-2'] } }).words).toBe('Blocked by 2 issues')
  expect(runInWords({ next: { blocked_by: [] } }).words).toBe('Comes next')
  expect(runInWords({ proven: { at: 1 } })).toMatchObject({ words: 'Proven', at: 1 })
  expect([1, 2, 3, 4].map(tryOf)).toEqual(['', 'second try', 'third try', '4th try'])
})

test('the pieces stand by what happens with them, and an empty group isn’t there', () => {
  const all = [running('TST-1', 1, { proven: { at: 1 } }), running('TST-2', 2, { works: { since: 1 } }), running('TST-3', 3, 'waits_for_merge'), running('TST-4', 1, { next: { blocked_by: [] } })]
  const said = (pieces: RunningPiece[], state: 'running' | 'paused' = 'running') => groupsOf(pieces, state).map(({ title, sub, pieces: its }) => [title, sub, its.map(({ issue }) => issue).join()])
  expect(said(all)).toEqual([['Working now', '2 agents, each in its own copy of the code', 'TST-2,TST-3'], ['Next', 'starts by itself', 'TST-4'], ['Done', '', 'TST-1']])
  // Nothing starts by itself while it is paused.
  expect(said(all, 'paused')[1]).toEqual(['Next', '', 'TST-4'])
  expect(said(all.slice(0, 2))).toEqual([['Working now', '1 agent, in its own copy of the code', 'TST-2'], ['Done', '', 'TST-1']])
})

test('only what has another state now is said', () => {
  const before = [running('TST-1', 1, { works: { since: 1 } }), running('TST-2', 2, { works: { since: 1 } })]
  expect(newsOf(before, [running('TST-1', 1, { proven: { at: 9 } }), running('TST-2', 2, { works: { since: 2 } })])).toBe('TST-1: Proven.')
  expect(newsOf(before, before)).toBe('')
  expect(newsOf(before, [running('TST-1', 1, { rests: { until: 9 } })])).toBe('TST-1: Rests.')
  expect(leadsInWords({ name: 'a', start: 'A' }, 'paused')).toBe('A leads this, paused')
  expect(leadsInWords({ name: 'a', start: 'A' }, 'finished')).toBe('A led this')
})
