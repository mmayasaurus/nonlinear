import { expect, test } from 'vitest'
import type { HistoryLine } from '../../wire/HistoryLine.ts'
import { lastChangeIn } from './last-change.ts'

const line = (event: number, more: Partial<HistoryLine> = {}): HistoryLine => ({
  event, step: event, at: 1, by: 'owner', issue: 'TST-1', what: 'issue.priority', before: 'None', after: 'High', together: 0,
  can_undo: true, undone: false, undone_by: null, outside: false, why_not: null, ...more,
})

test('the last change is the newest that can go back, and never the undo of another', () => {
  expect(lastChangeIn([])).toBeNull()
  expect(lastChangeIn([line(4)])).toEqual({ event: 4, words: 'TST-1, you changed the priority', values: ['None', 'High'], others: 0 })
  const taken = [line(6, { undoes: 5 }), line(5, { can_undo: false, undone: true, undone_by: 'owner' }), line(4, { what: 'issue.trash', before: 'Dye', after: null })]
  expect(lastChangeIn(taken)).toEqual({ event: 4, words: 'TST-1, you put it in the trash', others: 0 })
  expect(lastChangeIn([line(5, { can_undo: false, why_not: 'No.' }), line(4, { by: 'agent-a' })])).toBeNull()
})

test('it says how many other issues go back with it, and what it is about if that is no issue', () => {
  expect(lastChangeIn([line(4, { together: 1 })])).toMatchObject({ words: 'TST-1, you changed the priority, and another issue', others: 1 })
  expect(lastChangeIn([line(4, { together: 3 })])?.words).toBe('TST-1, you changed the priority, and 3 other issues')
  expect(lastChangeIn([line(4, { issue: null, what: 'project.goal' })])?.words).toBe('You changed the goal of a project')
})
