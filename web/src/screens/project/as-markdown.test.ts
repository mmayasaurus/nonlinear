import { expect, test } from 'vitest'
import type { Facts, Milestone } from '../planning/made-of.ts'
import { asMarkdown } from './as-markdown.ts'

const facts: Facts = { from: 0, to: 0, done: ['TST-1', 'TST-2'], added: [], canceled: [], sent_back: [], stuck: ['TST-3'], waits_for_owner: [], worked: 31.5 * 3_600_000 }
const step: Milestone = { id: 1, project: 1, name: 'The import', note: '', due_on: '2026-12-18', due_by: 'day', position: 1, all: 16, begun: 4, done: 12, finished_on: null }

test('an update as Markdown keeps apart what was said, the words, and what was counted', () => {
  expect(asMarkdown({ project: 'Claims and status', day: '2026-12-21', since: '2026-12-14', health: 'on_track', behind: [step], text: ' It goes on.\n', facts })).toBe(`## Claims and status: update of December 21

**On track**

The step The import was due on December 18, and 4 of its 16 issues are still open.

It goes on.

### Counted by Nonlinear since December 14

- 2 done: TST-1, TST-2
- 0 added
- 1 stuck: TST-3
- 31 hours of work
`)
})

test('what isn’t there leaves no gap', () => {
  expect(asMarkdown({ project: 'One', day: '2026-12-21', since: null, health: null, behind: [], text: 'It begins.', facts: { ...facts, done: [], stuck: [], worked: 0 } }))
    .toBe('## One: update of December 21\n\nIt begins.\n\n### Counted by Nonlinear\n\n- 0 done\n- 0 added\n')
})
