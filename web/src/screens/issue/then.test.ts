import { expect, test } from 'vitest'
import type { IssueView } from '../../wire/IssueView.ts'
import { afterTheWork } from './then.ts'

const issue = (level: string, who: IssueView['who_checks']['who'], owner = false) => ({
  proof_level: level,
  owner_accepts: owner,
  who_checks: { who, from: 'team' as const, set_for: 'the team TST' },
})

test('what comes after the work goes by who checks it', () => {
  expect(afterTheWork(issue('agent', 'other_kind'))).toBe('. Then another agent checks it.')
  expect(afterTheWork(issue('agent', 'any_other'))).toBe('. Then another agent checks it.')
  // Only the owner: by the choice, or by the level.
  expect(afterTheWork(issue('agent', 'owner', true))).toBe('. Then you check it.')
  expect(afterTheWork(issue('owner', 'nobody', true))).toBe('. Then you check it.')
  // Nobody: an agent's own word is enough, at the level "Another agent" alone.
  expect(afterTheWork(issue('agent', 'nobody'))).toBe('. Then nobody checks it.')
  // At "Checks" nobody has to look once every line is shown, whatever is chosen.
  expect(afterTheWork(issue('checks', 'nobody'))).toBe('')
  expect(afterTheWork(issue('checks', 'other_kind'))).toBe('')
})
