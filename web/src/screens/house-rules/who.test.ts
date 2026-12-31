import { expect, test } from 'vitest'
import type { RuleFor } from '../../wire/RuleFor.ts'
import { keyOf, whomOf } from './who.tsx'

// What the list and the address name comes back as what it was: a mistake here saves a rule for somebody else.
test('whom a rule is for comes back from its key', () => {
  const all: RuleFor[] = ['everybody', { family: 'Two words' }, { model: 'model-a-5' }, { team: 1 }, { project: 7 }, { crew: 4 }]
  expect(all.map((one) => whomOf(keyOf(one)))).toEqual(all)
})
