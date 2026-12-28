import { expect, test } from 'vitest'
import type { IssueView } from '../../wire/IssueView.ts'
import type { LabelView } from '../../wire/LabelView.ts'
import { withSeen } from './screen.tsx'

const claim = { crew: 'agent-a', since: 5 } as IssueView['claim']
const issue = { claim, owners: ['agent-b'], labels: ['Size › Big', 'Wool'] }
const label = (id: number, name: string, group: string | null = null): LabelView => ({ id, team: null, group, pick_one: false, name, color: null })
const choices = { labels: [label(1, 'Big', 'Size'), label(2, 'Wool'), label(3, 'Red')] }

test('a change says all that the owner saw: who had the issue, and which owners and labels were on it', () => {
  expect(withSeen({ field: 'status', from: 3, to: 4 }, issue, choices).from).toEqual({ status: 3, had: { crew: 'agent-a', since: 5 } })
  expect(withSeen({ field: 'owners', from: null, to: { add: ['owner'], remove: [] } }, issue, choices).from).toEqual({ add: ['agent-b'], remove: [] })
  expect(withSeen({ field: 'labels', from: null, to: { add: [3], remove: [] } }, issue, choices).from).toEqual({ add: [1, 2], remove: [] })
})

test('what a question has already named stays, and other fields are sent as they are', () => {
  const asked = { status: 3, had: { crew: 'agent-c', since: 1 } }
  expect(withSeen({ field: 'status', from: asked, to: 4 }, issue, choices).from).toEqual(asked)
  expect(withSeen({ field: 'priority', from: 2, to: 1 }, issue, choices)).toEqual({ field: 'priority', from: 2, to: 1 })
})
