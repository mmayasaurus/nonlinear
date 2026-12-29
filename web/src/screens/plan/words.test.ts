import { expect, test } from 'vitest'
import { known, madeUp } from '../../gallery/made-up.ts'
import type { LiveIssue } from './made-of.ts'
import { ask, calledIn, intoLine, leadName, stateOf } from './words.ts'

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
