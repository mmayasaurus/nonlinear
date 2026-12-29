import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import type { Limit, PlanAccount, PlanAnswer } from '../usage-and-files.ts'
import { Plans } from './plans.tsx'

// The account lines as words, at 2:46 PM on December 26.
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()
const now = at(26, 14, 46)
beforeAll(() => {
  vi.useFakeTimers({ now })
})
afterAll(() => {
  vi.useRealTimers()
})

const limit = (name: string, used: number, more: Partial<Limit> = {}): Limit => ({ name, used, full_again: at(29, 19), runs_out: null, stops_all: null, ...more })
const account = (answer: PlanAnswer, more: Partial<PlanAccount> = {}): PlanAccount => ({
  id: '1', name: 'Claude, account 1', program: 'Claude', agents: [], working: { agents: [], issues: [] }, credits: null, ask_again_at: null, answer, ...more,
})
const limits = (all: Limit[], more: Partial<PlanAccount> = {}) => account({ kind: 'limits', at: now, limits: all }, more)
const nothing = () => undefined
/** What the page says, without its marks. */
const says = (accounts: PlanAccount[], asking: string[] = [], off?: string) =>
  renderToStaticMarkup(<Plans accounts={accounts} asking={asking} onAsk={nothing} accountsHref="#accounts" onShowIssues={nothing} off={off} />)
    .replace(/<svg.*?<\/svg>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, '’')
    .replace(/\s+/g, ' ')

test('a limit that is used up is named, and nobody is said to be stopped unless the server says so', () => {
  const week = limit('This week, all models', 62)
  const page = says([limits([week, limit('This week, Opus', 100), limit('5 hours', 10)], { credits: true })])
  expect(page).toContain('“This week, Opus” is used up')
  expect(page).not.toContain('nobody can go on')
  expect(page).toContain('It could go on with credits, and those cost money.')
  // Without credits too: the server didn't say that this limit counts for everything.
  expect(says([limits([week, limit('This week, Opus', 100)])])).not.toContain('nobody can go on')
  expect(says([limits([week, limit('This week, Opus', 100, { stops_all: false })], { credits: false })])).not.toContain('nobody can go on')
  // The server says that this limit counts for everything.
  const all = limit('5 hours', 100, { stops_all: true })
  expect(says([limits([week, all])])).toContain('“5 hours” is used up, so nobody can go on with it now')
  expect(says([limits([week, all], { credits: false })])).toContain('“5 hours” is used up, so nobody can go on with it now No credits are left to go on with.')
  // With credits somebody can go on. The two sentences never stand together.
  const paid = says([limits([week, all], { credits: true })])
  expect(paid).toContain('“5 hours” is used up It could go on with credits, and those cost money.')
  expect(paid).not.toContain('nobody can go on')
  // It began again an hour ago, so nothing says that it is used up.
  expect(says([limits([limit('5 hours', 100, { full_again: at(26, 13), stops_all: true })])])).not.toContain('used up')
})

test('each limit that runs out says so by its name, not by its color alone', () => {
  const page = says([limits([
    limit('This week', 62),
    limit('This week, Opus', 91, { runs_out: at(26, 16) }),
    limit('5 hours', 80, { full_again: at(27, 19), runs_out: at(27, 9) }),
  ], { working: { agents: ['agent-e', 'agent-f'], issues: ['TST-21', 'TST-28'] } })])
  expect(page).toMatch(/At this speed “This week, Opus” runs out today around 4\sPM/)
  expect(page).toMatch(/At this speed “5 hours” runs out tomorrow around 9\sAM/)
  expect(page).not.toContain('it runs out')
  expect(page).toContain('agent-e and agent-f have 2 issues on it.')
})

test('what is no number shows as not known', () => {
  for (const used of [NaN, -3, null as unknown as number]) {
    const page = says([limits([limit('5 hours', used)])])
    expect(page, String(used)).toContain('5 hours Not known')
    expect(page).not.toContain('% used')
    expect(page).toContain('Of Claude, account 1 nothing is known now.')
  }
})

test('an answer that used a model says that the asking has stopped, and what to do', () => {
  const page = says([account({ kind: 'used_model', at: at(26, 14, 40), shows: '/usage', last: { at: at(26, 13, 50), limits: [{ name: 'This week', used: 33 }] } })])
  expect(page).toContain('Nonlinear has stopped asking Claude, account 1.')
  expect(page).toContain('Claude used a model to answer that, so Nonlinear has stopped asking it')
  expect(page).toContain('That took a little from this plan, and asking again would take more. In Claude itself, /usage shows how much is left.')
  expect(page).toMatch(/At 1:50\sPM it was: This week 33% used/)
  expect(page).toContain('Ask again')
})

test('each account says when it answered, if they didn’t answer together', () => {
  const [early, late] = [at(26, 14, 34), at(26, 14, 44)]
  const one = account({ kind: 'limits', at: early, limits: [limit('Week', 20)] })
  const two = account({ kind: 'limits', at: late, limits: [limit('Week', 30)] }, { id: '2', name: 'Codex' })
  const apart = says([one, two])
  expect(apart).toContain('Claude, account 1 Asked 12 min ago')
  expect(apart).toContain('Codex Asked 2 min ago')
  // Together: once at the top.
  const together = says([one, { ...two, answer: { kind: 'limits', at: early + 20_000, limits: [limit('Week', 30)] } }])
  expect(together.match(/Asked/g)).toHaveLength(1)
  expect(together).toContain('Asked 12 minutes ago')
})

test('an account that is being asked says so, and one that was asked just now can’t be asked yet', () => {
  const one = limits([limit('Week', 20)])
  const other = account({ kind: 'cannot_ask' }, { id: '2', name: 'GLM', program: 'GLM' })
  expect(says([one, other])).not.toContain('Asking')
  const asked = says([one, other], ['1'])
  expect(asked).toContain('Claude, account 1 Asking…')
  // All that can be asked are being asked, so the button at the top shows it too.
  expect(renderToStaticMarkup(<Plans accounts={[one, other]} asking={['1']} onAsk={nothing} accountsHref="#" onShowIssues={nothing} />)).toContain('aria-disabled="true"')
  expect(renderToStaticMarkup(<Plans accounts={[one, { ...one, id: '3' }, other]} asking={['1']} onAsk={nothing} accountsHref="#" onShowIssues={nothing} />)).not.toContain('aria-disabled="true"')
  const early = says([account({ kind: 'no_answer', at: now, last: null }, { ask_again_at: at(26, 14, 54) })])
  expect(early).toMatch(/It was asked a moment ago\. It can be asked again at 2:54\sPM/)
})

test('nothing leads to the AI accounts as long as that page isn’t in the window', () => {
  const seen = (accounts: PlanAccount[], accountsHref?: string) =>
    renderToStaticMarkup(<Plans accounts={accounts} asking={[]} accountsHref={accountsHref} onShowIssues={nothing} />)
  const [silent, paid] = [account({ kind: 'no_answer', at: now, last: null }), account({ kind: 'paid_key' })]
  for (const accounts of [[], [silent], [paid]]) {
    expect(seen(accounts, '/crew/accounts')).toContain('href="/crew/accounts"')
    expect(seen(accounts)).not.toMatch(/<a\b|Look at AI accounts/)
  }
  expect(seen([paid])).toContain('each request costs money.')
})
