import { expect, test } from 'vitest'
import type { AccountLimits } from '../../wire/AccountLimits.ts'
import type { AskView } from '../../wire/AskView.ts'
import type { Counts } from '../../wire/Counts.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { IssueView } from '../../wire/IssueView.ts'
import type { Tokens } from '../../wire/Tokens.ts'
import { nowOf, plansOf, tokensOf } from './from-server.ts'

const counts = (read: number, sessions = 1): Counts => ({ read, written: 0, read_again: 0, sessions })
const crew = (name: string, account: string | null): CrewView => ({
  id: 1, name, family: 'Claude', portrait: 'sheep-white', strengths: '', account, teams: [], teams_in_trash: [], on_shift: true,
})
const row = (id: string, more: Partial<IssueRow> = {}) => ({ id, flags: [], claim: null, ...more }) as unknown as IssueRow
const has = (who: string) => ({ claim: { crew: who } }) as Partial<IssueRow>
const limits: AccountLimits[] = [
  { is_asking: false, can_ask: false, account: null, name: 'Claude', program: 'claude', family: 'Claude', known: null },
  { is_asking: false, can_ask: true, account: 7, name: 'For work', program: 'claude', family: 'Claude', known: { at: 5, allowances: [{ name: '5 hours', left: { percent: 65 }, models: 'all', window: 300, starts_anew: 9, holds: 'together', costs_money: false, runs_out: null }] } },
  { is_asking: false, can_ask: false, account: null, name: 'Gemini', program: 'antigravity', family: 'Gemini', known: null },
]

test('an account that never said how full it is has no number, and no zero', () => {
  const [claude, work] = plansOf(limits, [crew('agent-a', 'For work'), crew('agent-b', null)], [row('TST-1', has('agent-a')), row('TST-2', has('agent-b')), row('TST-3')])
  expect(claude).toMatchObject({ agents: [], answer: { kind: 'cannot_ask' } })
  expect(work?.answer).toMatchObject({ kind: 'limits', at: 5, limits: [{ name: '5 hours', used: 35, full_again: 9, runs_out: null }] })
  expect(work?.agents).toEqual([{ name: 'agent-a', portrait: 'sheep-white' }])
  expect(work?.working).toEqual({ agents: ['agent-a'], issues: ['TST-1'] })
})

const said: Tokens = {
  previous: [], projects: [{ id: null, name: null, counts: counts(30) }], earlier_prices: [], spent: { reported: 0, estimated: 0, unknown: 0 }, sources: [],
  is_counting: true, from: 0, to: 1, days: [{ day: '2026-12-28', tokens: 30 }], agents: [], no_agent: counts(30),
  programs: [
    { program: 'claude', counts: counts(30), since: '2026-12-28', not_understood: 0, not_read: 2,
      accounts: [
        { account: null, name: 'Claude', counts: counts(20) },
        { account: 7, name: 'For work', counts: counts(0, 0) },
        { account: 3, name: null, counts: counts(10) },
      ] },
    { program: 'codex', counts: counts(0, 0), since: null, not_understood: 0, not_read: 0, accounts: [] },
  ],
  counted_programs: ['Claude', 'Codex'], models: [{ name: null, counts: counts(30) }], issues: [], other_issues: null, no_issue: { tokens: 30, sessions: 1 },
  would_have_cost: null, is_reading: false, files: null,
}
const of = { span: '30', limits, folders: [{ program: 'Claude', folder: '~/.claude/projects' }] } as const

test('every number is the server’s own, also of what was removed and of what nobody counts', () => {
  const page = tokensOf(said, of)
  if (!page || 'folders' in page) throw new Error('It is counted.')
  expect(page.accounts.map(({ name, counts }) => [name, counts?.read])).toEqual([['Claude', 20], ['For work', 0], ['Removed account', 10], ['Gemini', undefined]])
  expect(page.programs.map(({ name, counts }) => [name, counts?.read])).toEqual([['Claude', 30], ['Codex', 0], [plansOf(limits, [], [])[2]?.program, undefined]])
  expect(page.models).toEqual([{ name: 'Unknown', counts: counts(30) }])
  expect(page.projects[0]?.name).toBe('No project')
  expect(page.no_issue).toEqual({ tokens: 30, sessions: 1 })
  expect(page.missing).toEqual([{ program: 'Claude', not_read: 2, not_understood: 0 }])
  // Without a price nothing is said about money.
  expect([page.would_have_cost, page.paid_in_span]).toEqual([null, null])
  const priced = tokensOf({ ...said, would_have_cost: { micros: 2_500_000, partial: true, without: ['model-b', null] } }, of)
  expect(priced).toMatchObject({ would_have_cost: { dollars: 2.5, without: ['model-b', 'a model that isn’t named'] } })
})

test('while it is off, it says what would be read, and whether there is something from before', () => {
  const off = { ...said, is_counting: false }
  expect(tokensOf(off, of)).toEqual({ folders: of.folders, counted_before: true })
  expect(tokensOf({ ...off, programs: said.programs.map((one) => ({ ...one, since: null })) }, of)).toMatchObject({ counted_before: false })
  // Not before all of it is known.
  expect(tokensOf(off, { ...of, folders: undefined })).toBeNull()
  expect(tokensOf(undefined, of)).toBeNull()
})

const ask = (id: number, asked_at: number, answered_at: number | null = null) => ({ id, asked_at, answered_at }) as AskView

test('how much waits for the owner is the core’s own number, and no flag of a row adds to it', () => {
  const of = (waiting: number, asks: AskView[], checks: Partial<IssueView>[] = []) => ({ asks, checks: checks as IssueView[], numbers: { waiting, triage: 0, unread: 0 }, at: 1 })
  const stuck = row('TST-4', { ...has('agent-a'), flags: ['stuck', 'waiting_on_you'] })
  expect(nowOf(of(2, [ask(1, 30), ask(2, 20), ask(3, 10, 11)]), [stuck])).toEqual({ waiting: 2, oldest: 20, stuck: [{ agent: 'agent-a', issue: 'TST-4' }] })
  expect(nowOf(of(2, [ask(1, 30)], [{ comments: [], updated_at: 12 }]), [])).toMatchObject({ waiting: 2, oldest: 12 })
  expect(nowOf(of(0, []), [row('TST-5', { flags: ['needs_your_check'] })])).toEqual({ waiting: 0, oldest: null, stuck: [] })
})
