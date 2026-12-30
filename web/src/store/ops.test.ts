import { expect, test } from 'vitest'
import { putOnto, rebase } from './ops.ts'

const from = { '*': 'agent', bug: 'agent', chore: 'checks' }

test('of the rules for proof only the type that somebody picked goes onto what is there now', () => {
  const change = { field: 'proof_rules', from, to: { ...from, chore: 'owner' } } as const
  const now = { '*': 'agent', bug: 'checks', chore: 'checks', docs: 'checks' }
  expect(putOnto(change, now)).toEqual({ ...now, chore: 'owner' })
  expect(rebase(change, now)).toEqual({ field: 'proof_rules', from: now, to: { ...now, chore: 'owner' } })
  // Somebody else changed the same type: the one that was picked here counts.
  expect(putOnto(change, { ...now, chore: 'agent' })).toEqual({ ...now, chore: 'owner' })
})

test('any other change wants what it wanted, whatever is there now', () => {
  expect(putOnto({ field: 'name', from: 'Old', to: 'New' }, 'Another')).toBe('New')
  expect(putOnto({ field: 'repos', from: ['a/b'], to: [] }, ['a/b', 'c/d'])).toEqual([])
})
