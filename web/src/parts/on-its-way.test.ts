import { expect, test } from 'vitest'
import type { Op } from '../wire/Op.ts'
import { answerOnItsWay, checkOnItsWay, isOnItsWay, updateOnItsWay } from './on-its-way.ts'
import type { QuestionProps } from './question.tsx'
import type { VerdictProps } from './verdict.tsx'

const goes = (op: Op) => ({ op, needsYou: false })
const refused = (op: Op) => ({ op, needsYou: true })
const answer: Op = { owner: { answer: { ask: 15, answer: 'Keep them' } } }
const check: Op = { check: { id: 'TST-6', pass: false, text: 'The card' } }
const comment = (body: string): Op => ({ comment: { id: 'TST-6', body } })
const others = [goes('whoami'), goes({ owner: 'back_up_now' }), goes({ edit: [] })]

test('an answer is on its way for its own question, and so is the no to one that was passed on', () => {
  expect(answerOnItsWay([...others, goes(answer)], 15)).toEqual({ answer: 'Keep them' })
  expect(answerOnItsWay([goes(answer)], 16)).toBeUndefined()
  expect(answerOnItsWay([goes({ owner: { reject_report: { ask: 15 } } })], 15)).toEqual({ answer: null })
})

test('a check is on its way for its own issue', () => {
  expect(checkOnItsWay([...others, goes(comment('Hello')), goes(check)], 'TST-6')).toEqual({ pass: false, text: 'The card' })
  expect(checkOnItsWay([goes(check)], 'TST-7')).toBeUndefined()
})

test('a comment stays on its way for its issue while somebody writes on', () => {
  expect(isOnItsWay([...others, goes(comment('Hello'))], comment('Hello'))).toBe(true)
  expect(isOnItsWay([goes(comment('Hello'))], comment('Hello there'))).toBe(true)
  expect(isOnItsWay([goes(comment('Hello'))], { comment: { id: 'TST-7', body: 'Hello' } })).toBe(false)
})

test('something new for the shared brain stays on its way while somebody writes on', () => {
  const learn = (text: string, kind = 'rule', project = 1): Op => ({ learn: { kind, text, source: null, project } })
  const sent = [...others, goes(learn('Use tabs'))]
  expect(isOnItsWay(sent, learn('Use tabs'))).toBe(true)
  expect(isOnItsWay(sent, learn('Use tabs, never spaces'))).toBe(true)
  // The field for a decision is another one, and so is the same field of another project.
  expect(isOnItsWay(sent, learn('Use tabs', 'decision'))).toBe(false)
  expect(isOnItsWay(sent, learn('Use tabs', 'rule', 2))).toBe(false)
})

test('a new project stays on its way for its team while somebody writes on', () => {
  const make = (name: string, team = 'TST'): Op => ({
    owner: { add_project: { team, name, goal: '', color: null, state: null, priority: 0, lead: null, starts_on: null, due_on: null } },
  })
  expect(isOnItsWay([goes(make('Claims'))], make('Claims and shifts'))).toBe(true)
  expect(isOnItsWay([goes(make('Claims'))], make('Claims', 'WEB'))).toBe(false)
})

test('a new agent, a new account and a change of an agent stay on their way, whatever is written meanwhile', () => {
  const agent = (name: string): Op => ({ owner: { add_crew: { name, family: '', portrait: null, strengths: '', account_label: null, teams: [] } } })
  const account = (label: string): Op => ({ window: { add_account: { label, program: 'codex', own_key: false, usual: false } } })
  const change = (crew: number, to: string): Op => ({ edit: [{ what: { crew }, changes: [{ field: 'name', from: 'agent-a', to }] }] })
  const retire = (id: string, had = {}): Op => ({ owner: { trash: [{ kind: 'crew', id, had }] } })
  for (const [sent, now, other] of [
    [agent('agent-n'), agent(''), account('')],
    [account('First'), account('Second'), agent('')],
    [change(3, 'agent-z'), { edit: [{ what: { crew: 3 }, changes: [] }] }, change(4, 'agent-z')],
    [retire('3', { 'TST-1': { crew: 'agent-a', since: 1 } }), retire('3'), retire('4')],
  ] satisfies [Op, Op, Op][]) {
    expect(isOnItsWay([...others, goes(sent)], now)).toBe(true)
    expect(isOnItsWay([...others, goes(sent)], other)).toBe(false)
    expect(isOnItsWay([refused(sent)], now)).toBe(false)
  }
})

test('an update that was sent is known again by whoever comes back to its project', () => {
  const publish: Op = { owner: { publish_update: { project: 3, draft: null, health: 'on_track', text: 'It goes on.' } } }
  const keep: Op = { draft_update: { project: '3', over: null, health: 'on_track', text: 'It goes on.' } }
  expect([publish, keep].map((op) => updateOnItsWay([goes(op)], 3))).toEqual(['publish', 'keep'])
  expect(updateOnItsWay([goes(publish)], 4)).toBeUndefined()
  expect(updateOnItsWay([refused(publish)], 3)).toBeUndefined()
})

test('what the server refused isn’t on its way any more', () => {
  expect(answerOnItsWay([refused(answer)], 15)).toBeUndefined()
  expect(checkOnItsWay([refused(check)], 'TST-6')).toBeUndefined()
  expect(isOnItsWay([refused(comment('Hello'))], comment('Hello'))).toBe(false)
})

test('the compiler asks every box what is on its way', () => {
  // @ts-expect-error: a question that can't know it would take a second answer.
  const question: Pick<QuestionProps, 'onItsWay'> = {}
  // @ts-expect-error: and so would a check.
  const check: Pick<VerdictProps, 'onItsWay'> = {}
  expect([question, check]).toEqual([{}, {}])
})
