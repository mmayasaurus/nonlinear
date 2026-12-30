import { expect, test } from 'vitest'
import type { InTriage } from './made-of.ts'
import { cameBetween, givenChanges, takingIn, takingSaid, textOfTaking, type Taking } from './taking.ts'

const issue: InTriage = {
  id: 'TST-1', title: 'Something', type: null, project: null, labels: [], priority: 0, owners: [], outside: false,
  created_at: 1, description: '', estimate: null, created_by: 'agent-a', creator_is_person: false, done_means: [], found_at: null, away: null, suggestions: [], links: [],
}
const projects = [{ id: 1, name: 'Claims and status' }]
const taking: Taking = { to: null, given: { priority: 4, project: 1 }, from: { priority: 0, project: null } }

test('what was chosen is a text and comes back as it was, and nothing chosen is no draft', () => {
  expect(takingIn(textOfTaking(taking) ?? '')).toEqual(taking)
  const nothing = takingIn(undefined)
  expect(textOfTaking(nothing)).toBeNull()
  for (const odd of ['', 'Mine', 'null', '[]', '{"given":{"priority":"high"},"to":4}']) expect(takingIn(odd)).toEqual(nothing)
})

test('it is said in words, with what came between', () => {
  expect(takingSaid({ ...taking, to: 'Backlog' }, projects)).toBe('Project: Claims and status\nPriority: Low\nIt goes to Backlog')
  expect(cameBetween(taking, issue, projects)).toEqual([])
  expect(cameBetween(taking, { ...issue, priority: 1 }, projects)).toEqual(['Priority is Urgent now. You chose Low before that came.'])
  // Somebody else chose the same.
  expect(cameBetween(taking, { ...issue, priority: 4 }, projects)).toEqual([])
})

test('a change says what stood there when the window opened, and what is so already is no change', () => {
  expect(givenChanges(taking.given, issue, { ...issue, project: 1 })).toEqual([{ field: 'priority', from: 0, to: 4 }])
})
