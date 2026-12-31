import { expect, test } from 'vitest'
import type { FactView } from '../../wire/FactView.ts'
import { lineOf } from './line.ts'

const fact = (more: Partial<FactView>): FactView => ({
  id: 7, outside: false, kind: 'decision', text: 'Yes.', author: 'owner', at: 1, source: null, project: 1, team: 'TST', asked: null, reported: false,
  checked_at: null, checked_by: null, check_again_on: null, last_used_at: null, last_used_by: null, ...more,
})
const hrefOf = (issue: string) => (issue === 'TST-1' ? '/issue/TST-1' : undefined)

test('the owner is nobody of the crew, and a question leads to its issue', () => {
  const line = lineOf(fact({ checked_at: 2, checked_by: 'owner', asked: { ask: 3, issue: 'TST-1', by: 'agent-a' } }), hrefOf)
  expect(line).toMatchObject({ author: null, checked_by: null, asked: { by: 'agent-a', href: '/issue/TST-1' } })
  expect(lineOf(fact({ author: 'agent-a', checked_by: 'agent-b' }), hrefOf)).toMatchObject({ author: 'agent-a', checked_by: 'agent-b', asked: null })
})

test('a question whose issue is gone leads nowhere, and a kind that nobody knows has no line', () => {
  expect(lineOf(fact({ asked: { ask: 3, issue: null, by: null } }), hrefOf)?.asked).toEqual({ by: 'an agent', href: undefined })
  expect(lineOf(fact({ kind: 'poem' }), hrefOf)).toBeUndefined()
})
