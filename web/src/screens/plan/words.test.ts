import { expect, test } from 'vitest'
import { known, madeUp } from '../../gallery/made-up.ts'
import type { DidLine, LiveIssue } from './made-of.ts'
import { ask, calledIn, changeInWords, intoLine, leadName, offerTitle, stateOf, tookInWords, undoOf } from './words.ts'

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
