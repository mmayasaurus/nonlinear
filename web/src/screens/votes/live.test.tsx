import { renderHooks, renderWithHooks, resetHooks, runLayouts } from '../../../scripts/hooks.tsx'
import { beforeEach, expect, test, vi } from 'vitest'
import type { EndedVote } from '../../wire/EndedVote.ts'
import type { Estimates } from '../../wire/Estimates.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { VotesPage } from '../../wire/VotesPage.ts'
import { useSizeOfIssue } from './live.tsx'

const estimates: Estimates = { scale: 'fibonacci', longer: false, zero: false, split_above: null }
let answer: VotesPage
vi.mock('../../store/hooks.tsx', () => ({
  useAnswer: () => ({ answer, problem: undefined, isGone: false }),
  useBasics: () => ({ crew: [], teams: [{ prefix: 'TST', estimates }] }),
  useLast: (now: unknown) => now,
  useNotNow: () => undefined,
  usePref: (_: string, first: unknown) => [first, () => undefined],
}))
vi.mock('../panes/said-here.ts', () => ({ useSaidHere: () => () => Promise.resolve(undefined) }))
vi.mock('../shell/undoing.tsx', () => ({ useUndoing: () => ({}) }))
vi.mock('../brain/today.ts', () => ({ useToday: () => '2027-01-01' }))

const round = (id: number, why: string, settled: boolean): EndedVote => ({
  id, ended_at: id, skipped: [], settled, result: { too_few: { said: [{ who: 'agent-a', size: 5, why }], of: 2 } },
})
const shows = (ended: EndedVote[], isRunning: boolean) => {
  const running = isRunning ? { id: 3, until: null, asked: [{ crew: 'agent-a', has_voted: false }], mine: null } : null
  answer = { total: 1, next: null, issues: [{ issue: 'TST-1', title: '', outside: false, estimates, sizes: '', running, ended, rounds: ended.length }] }
  resetHooks()
  const writing = { drafts: {}, write: () => undefined, putAway: () => undefined } as unknown as Parameters<typeof useSizeOfIssue>[0]['writing']
  const size = renderHooks(() => useSizeOfIssue({
    issue: { id: 'TST-1', team: 'TST', estimate: null } as unknown as IssueView, writing,
    onEstimate: () => Promise.resolve(undefined), onAddSubIssue: undefined, onDescription: () => undefined,
  }))
  resetHooks()
  return renderWithHooks(<>{size.beside}{size.top}</>, runLayouts)
}
beforeEach(resetHooks)

test('the rounds that are over can always be found', () => {
  const [last, first] = [round(2, 'The last one.', true), round(1, 'The first one.', false)]
  // Settled, or another round runs: nothing waits for the owner, so they are behind one press.
  for (const isRunning of [false, true]) {
    expect(shows([last, first], isRunning)).toMatch(/<button[^>]*aria-expanded="false"[^>]*>.*Earlier rounds/)
  }
  // The last one waits for the owner, with the others below it.
  const html = shows([{ ...last, settled: false }, first], false)
  expect(html).toContain('The last one.')
  expect(html).toContain('The first one.')
  expect(html.match(/<h3>Earlier rounds/g)).toHaveLength(1)
  expect(shows([], true)).not.toContain('Earlier rounds')
})
