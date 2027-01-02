import { expect, test } from 'vitest'
import type { Flag } from '../../wire/Flag.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { AgentWork } from '../../wire/AgentWork.ts'
import { workPulls } from './pull-words.ts'
import { asWord, doingNow, nameTrouble, whenRetired } from './words.ts'

const row = (id: string, ...flags: Flag[]) => ({ id, flags }) as IssueRow
const work = (some: Partial<AgentWork> = {}): AgentWork => ({
  has: [], checks: [], owns: [], lately: [], pulls: [], pulls_in_all: 0, waiting_on_you: 0, held_by: [], ...some,
})
const crew = (id: number, name: string) => ({
  id, name, family: 'Claude', portrait: null, strengths: '', account: null, teams: [], teams_in_trash: [],
})

test('when an agent is retired, only what is in progress goes back to To do', () => {
  const kind = (id: string, status_kind: string, owners: string[] = []) => ({ ...row(id), status_kind, owners })
  const has = [kind('TST-1', 'progress', ['agent-a']), kind('TST-2', 'review'), kind('TST-3', 'progress'), kind('TST-4', 'needs_check')]
  const lately = (id: string, status_kind: string) => ({
    row: kind(id, status_kind, ['agent-a', 'agent-b']), what: 'let_go' as const, at: 1,
  })
  expect(whenRetired(work({
    has, checks: [kind('TST-5', 'needs_check')], owns: [kind('TST-6', 'todo', ['agent-a'])], lately: [lately('TST-7', 'todo'), lately('TST-8', 'done')],
  }), 'agent-a')).toEqual({
    back: ['TST-1', 'TST-3'],
    stays: ['TST-2', 'TST-4'],
    checks: ['TST-5'],
    owns: ['TST-6', 'TST-1'],
    shared: ['TST-7'],
    // What the question names, each issue once: the yes carries these.
    seen: ['TST-1', 'TST-3', 'TST-2', 'TST-4', 'TST-5', 'TST-6', 'TST-7'],
  })
})

test('a pull already shown with an issue gets its checks, and the same number elsewhere stays visible', () => {
  const pull = { repo: 'agent-a/one', number: 3, state: 'open', from_outside: false } as const
  const checked = { ...pull, status: { verdict: 'clean' as const, reasons: [], passed: 1, failed: 0, running: 0, total: 1, open_conversations: 0, conversations_complete: true, checks_complete: true, looked_at: 1, valid_until: 2 } }
  const other = { ...pull, repo: 'agent-b/one' }
  const { others, onIssue } = workPulls(work({
    has: [{ ...row('TST-1'), pulls: [pull] }], pulls: [checked, other], pulls_in_all: 2,
  }))
  expect(onIssue(pull)).toEqual(checked)
  expect(others).toEqual([other])
})

test('what an agent is doing: what needs the owner goes first', () => {
  const now = (some: Partial<AgentWork>) => doingNow(work(some), true).words
  const [plain, quiet, stuck] = [row('TST-1'), row('TST-2', 'running_quiet'), row('TST-3', 'flagged', 'stuck')]
  expect(now({})).toBe('Has nothing now')
  expect(now({ checks: [plain] })).toBe('Checking TST-1')
  expect(now({ has: [plain], checks: [quiet] })).toBe('Working on TST-1')
  expect(now({ has: [plain, quiet] })).toBe('Quiet on TST-2')
  const asks = row('TST-4', 'waiting_on_you')
  expect(now({ has: [plain, quiet, asks], waiting_on_you: 1 })).toBe('Waiting on you')
  expect(now({ has: [plain, quiet, stuck, asks], waiting_on_you: 1 })).toBe('Stuck on TST-3')
  // A question about an issue that it doesn't have holds nothing up, unless it has nothing at all.
  expect(now({ has: [plain], waiting_on_you: 1 })).toBe('Working on TST-1')
  expect(now({ checks: [plain], waiting_on_you: 1 })).toBe('Checking TST-1')
  expect(now({ waiting_on_you: 1 })).toBe('Waiting on you')
  // It only owns this one. That it is stuck says nothing about the agent.
  expect(now({ owns: [stuck] })).toBe('Has nothing now')
})

test('whoever isn’t on shift isn’t working, whatever it still has', () => {
  expect(doingNow(work({ has: [row('TST-1', 'stuck')], waiting_on_you: 2 }), false).words).toBe('Not on shift')
})

test('whoever was asked to stop says that first, until it has stopped', () => {
  expect(doingNow(work({ has: [row('TST-1', 'stuck')], waiting_on_you: 2 }), true, true)).toMatchObject({ word: 'Stop requested', words: 'Stop requested' })
  expect(doingNow(work(), false, true).words).toBe('Not on shift')
})

test('a name that can’t be had says why, and what to do', () => {
  const all = { crew: [crew(1, 'agent-a')], retired: [crew(2, 'agent-b')] }
  expect(nameTrouble('', all)).toBeUndefined()
  expect(nameTrouble('  ', all)).toBeUndefined()
  expect(nameTrouble('agent-c', all)).toBeUndefined()
  expect(nameTrouble(' Agent-A ', all)).toBe('agent-a is in the crew already. Choose another name.')
  expect(nameTrouble('AGENT-B', all)).toBe('agent-b is retired. Reactivate this agent or choose another name.')
  expect(nameTrouble('Owner', all)).toBe('Nonlinear uses this name itself. Choose another name.')
  expect(nameTrouble('x'.repeat(100), all)).toBeUndefined()
  expect(nameTrouble('x'.repeat(101), all)).toBe('Use up to 100 letters.')
  // It may keep its own.
  expect(nameTrouble('Agent-a', { ...all, own: 1 })).toBeUndefined()
})

test('a name is one word of a command, whatever is in it', () => {
  expect(asWord('agent-a')).toBe('agent-a')
  expect(asWord('agent a')).toBe("'agent a'")
  expect(asWord('it’s; $HOME')).toBe("'it’s; $HOME'")
  expect(asWord("o'a")).toBe(String.raw`'o'\''a'`)
})
