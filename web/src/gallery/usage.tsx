import { use, useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { dayAt, later } from '../parts/days.ts'
import { Toasts } from '../parts/toast.tsx'
import { usualLook, useLook } from '../theme/look.ts'
import type { Agent, Behind, Limit, NotCounting, PlanAccount, Period, Span, Tokens, WorkNow, WorkStats } from '../screens/usage-and-files.ts'
import { Usage } from '../screens/usage/usage.tsx'
import { UsageWork } from '../screens/usage/work.tsx'
import { PlanPrice, type PlanProps, type Unit } from '../screens/usage/at-prices.tsx'
import type { Way } from '../screens/usage/tokens.tsx'
import { called, ServerAway } from './called.ts'
import { fileStates } from './files.tsx'
import { NamesPage } from './part.tsx'
import './usage.css'

// "Usage and stats" with made-up numbers. They are those of the drawings, so that the two can
// be laid beside each other.

const faces = ['skein-violet', 'sheep-white', 'sheep-brown', 'sheep-gray', 'skein-yellow', 'skein-red', 'skein-blue', 'skein-green', 'sheep-cream']
const crew: Agent[] = faces.map((portrait, i) => ({ name: `agent-${'abcdefghi'.charAt(i)}`, portrait }))
const some = (...which: number[]) => which.flatMap((i) => crew[i] ?? [])

const MINUTE = 60_000
const HOUR = 60 * MINUTE
/** Hours and days from now would say other words at another time of the day. So everything
    counts from the clock on the wall. */
const clock = (days: number, hour: number, minute = 0) => {
  const at = new Date()
  at.setDate(at.getDate() + days)
  at.setHours(hour, minute, 0, 0)
  return at.getTime()
}
const START = Date.now()
const dayBefore = (i: number) => dayAt(clock(-i, 12))

const limit = (name: string, used: number, full_again: number | null, runs_out: number | null = null, stops_all: boolean | null = null): Limit => ({ name, used, full_again, runs_out, stops_all })
const ASKED = START - 2 * MINUTE
const plan = (id: string, name: string, program: string, agents: Agent[], limits: Limit[]): PlanAccount => ({
  id, name, program, agents, working: { agents: [], issues: [] }, credits: null, ask_again_at: null, answer: { kind: 'limits', at: ASKED, limits },
})
const one = plan('1', 'Claude, account 1', 'Claude', some(1, 3), [
  limit('This week, all models', 62, clock(3, 19)), limit('This week, Opus', 48, clock(3, 19)), limit('5 hours', 35, START + 2 * HOUR),
])
const two = plan('2', 'Claude, account 2', 'Claude', some(0, 2, 8), [
  limit('This week, all models', 33, clock(3, 19)), limit('This week, Opus', 21, clock(3, 19)), limit('5 hours', 18, START + 3 * HOUR),
])
const codex: PlanAccount = {
  // It is Codex's only limit, and the server says that it counts for everything.
  ...plan('3', 'Codex', 'Codex', some(4, 5), [limit('30 days', 91, clock(14, 9), START + 2.2 * HOUR, true)]),
  working: { agents: ['agent-e', 'agent-f'], issues: ['TST-21', 'TST-28'] },
  credits: false,
}
const gemini = plan('4', 'Gemini, in Antigravity', 'Gemini', some(6), [limit('This week', 22, clock(5, 9)), limit('5 hours', 40, START + 4 * HOUR)])
const other: PlanAccount = { ...plan('5', 'GLM', 'GLM', some(7), []), answer: { kind: 'cannot_ask' } }
const accounts = [one, two, codex, gemini, other]
const last = (at: number, week: number, hours: number) => ({ at, limits: [{ name: 'This week', used: week }, { name: '5 hours', used: hours }] })
const troubled: PlanAccount[] = [
  one,
  { ...two, answer: { kind: 'no_answer', at: START - 2 * MINUTE, last: last(START - 56 * MINUTE, 33, 18) } },
  { ...codex, answer: { kind: 'paid_key' } },
  gemini,
  other,
]
const odd: PlanAccount[] = [{ ...one, answer: { kind: 'odd', at: ASKED, shows: '/usage', last: last(START - 56 * MINUTE, 62, 35) } }, two, codex, gemini, other]
/** One model is used up, one account answered ten minutes before the others, one used a model
    to answer, and one was asked a moment ago. */
const mixed: PlanAccount[] = [
  { ...plan('1', 'Claude, account 1', 'Claude', some(1, 3), [
    limit('This week, all models', 62, clock(3, 19)), limit('This week, Opus', 100, clock(3, 19)), limit('5 hours', 91, START + 2 * HOUR, START + HOUR),
  ]), credits: true, working: { agents: ['agent-b'], issues: ['TST-14'] }, ask_again_at: START + 8 * MINUTE },
  { ...two, answer: { kind: 'used_model', at: START - 12 * MINUTE, shows: '/usage', last: last(START - 56 * MINUTE, 33, 18) } },
  { ...gemini, answer: { kind: 'no_answer', at: ASKED, last: null }, ask_again_at: START + 8 * MINUTE },
  other,
]

const SHAPE = [62, 18, 9, 58, 71, 66, 80, 74, 22, 14, 69, 88, 77, 92, 85, 31, 20, 79, 96, 104, 90, 83, 35, 41, 88, 112, 95, 46, 70, 78]
const TOTAL = 16_580_000
const K = 1_000
const M = 1_000_000
const counts = (read: number, written: number, read_again: number, sessions: number) => ({ read: read * K, written: written * K, read_again: read_again * M, sessions })
const titled = (id: string, title: string, status_kind: string, agents: Agent[], tokens: number, sessions: number) => ({ id, title, status_kind, agents, tokens: tokens * K, sessions })
const tokens: Tokens = {
  span: '30',
  days: SHAPE.map((part, i) => ({ day: dayBefore(29 - i), tokens: Math.round((part * TOTAL) / SHAPE.reduce((a, b) => a + b)) })),
  agents: crew.map((agent, i) => ({
    ...agent,
    model: ['Opus', 'Opus', 'Sonnet', 'Opus', 'GPT', 'GPT', null, null, 'Sonnet'][i] ?? null,
    counts: [counts(2900, 520, 38, 22), counts(3600, 760, 52, 31), counts(2300, 430, 30, 24), counts(1500, 330, 19, 15), counts(1700, 340, 21, 18), counts(1400, 280, 17, 21), null, null, counts(400, 120, 5, 7)][i] ?? null,
  })),
  programs: [{ name: 'Claude', counts: counts(10_700, 2160, 144, 99) }, { name: 'Codex', counts: counts(3100, 620, 38, 39) }, { name: 'Gemini', counts: null }, { name: 'GLM', counts: null }],
  no_agent: null,
  accounts: [
    { key: '1', name: 'Claude, account 1', counts: counts(5100, 1090, 71, 46) },
    { key: '2', name: 'Claude, account 2', counts: counts(4700, 910, 62, 44) },
    { key: '3', name: 'Codex', counts: counts(3100, 620, 38, 39) },
    { key: '4', name: 'Codex, for work', counts: counts(0, 0, 0, 0) },
    { key: '5', name: 'An account that you removed', counts: counts(900, 160, 11, 9) },
    { key: '6', name: 'Gemini, in Antigravity', counts: null },
  ],
  projects: [{ name: 'No project', counts: counts(13_800, 2780, 182, 138) }],
  models: [{ name: 'Opus', counts: counts(8000, 1610, 109, 68) }, { name: 'Sonnet', counts: counts(2700, 550, 35, 31) }, { name: 'GPT', counts: counts(3100, 620, 38, 39) }],
  issues: [
    titled('TST-14', 'Two agents can’t claim the same issue', 'progress', some(1), 2100, 6),
    titled('TST-32', 'Save a full copy first', 'done', some(2), 1500, 9),
    titled('TST-21', 'Bring issues over from somewhere else', 'progress', some(4), 1400, 7),
    titled('TST-6', 'Undo anything an agent did', 'needs_check', some(1), 1200, 5),
    titled('TST-15', 'See everything that waits for you', 'progress', some(3), 900, 4),
    titled('TST-28', 'Work without the internet, and catch up later on by itself', 'todo', some(5), 800, 4),
    titled('TST-12', 'Drag a card between columns', 'todo', some(2), 700, 3),
  ],
  other_issues: { more: 0, issues: 37, tokens: 6 * M, sessions: 72 },
  no_issue: { tokens: 1980 * K, sessions: 28 },
  counted_programs: ['Claude', 'Codex'],
  would_have_cost: { dollars: 198, without: [] },
  paid_in_span: [],
  is_reading: false,
  files: null,
  missing: [],
}
// The examples from UsageAtPrices. The same sessions feed every breakdown.
function atPrices(month: boolean): Tokens {
  const november = [20, 30, 10, 40, 50, 30, 40, 20, 30, 50, 10, 30, 30, 40, 50, 20, 30, 10, 20, 40, 30, 10, 30, 50, 30, 10, 20, 30, 50, 40]
  const cost = month ? november : [...november.slice(-12), 40, 60, 40, 30, 60, 50, 30, 50, 60, 40, 50, 50, 60, 30, 40, 50, 40, 60]
  const daily = [3, 5, 2, 1, 4, 3, 4, 1, 2, 3, 5, 3, 4, 5, 4, 3, 6, 6, 3, 5, 6, 4, 5, 5, 6, 3, 4, 5, 4, 6]
  const rows = [
    { who: 1, account: 0, model: 'Opus', read: 20, written: 10, again: 100, sessions: 30, dollars: 400, issues: [14, 6] },
    { who: 3, account: 0, model: 'Opus', read: 10, written: 5, again: 50, sessions: 15, dollars: 200, issues: [15] },
    ...[4, 5].map((who) => ({ who, account: 2, model: 'GPT', read: 12, written: 8, again: 200, sessions: 20, dollars: 120, issues: [who === 4 ? 21 : 28] })),
    { who: 8, account: 1, model: 'Sonnet', read: 5, written: 2, again: 50, sessions: 10, dollars: 60, issues: [-1] },
    ...(month ? [{ who: 0, account: 1, model: 'Haiku', read: 6, written: 2, again: 40, sessions: 10, dollars: null, issues: [0] }] : [
      { who: 0, account: 1, model: 'Opus', read: 10, written: 4, again: 60, sessions: 20, dollars: 180, issues: [0] },
      { who: 2, account: 1, model: 'Sonnet', read: 10, written: 4, again: 100, sessions: 20, dollars: 120, issues: [32, 12] },
    ]),
  ]
  const priced = (dollars: number, partial = false) => ({ would_have_cost: { micros: dollars * M, partial } })
  const together = (group: typeof rows) => {
    const much = (key: 'read' | 'written' | 'again' | 'sessions' | 'dollars') => group.reduce((n, r) => n + (r[key] ?? 0), 0)
    return { ...counts(much('read') * K, much('written') * K, much('again'), much('sessions')), ...(group.some((r) => r.dollars !== null) && priced(much('dollars'), group.some((r) => r.dollars === null))) }
  }
  const issue = (n: number) => {
    const row = rows.find((r) => r.issues.includes(n))
    if (!row) return null
    const parts = row.issues.length
    return { tokens: (row.read + row.written) * M / parts, sessions: row.sessions / parts, ...(row.dollars !== null && priced(row.dollars / parts)) }
  }
  const first = month ? '2026-11-01' : '2026-11-19'
  return {
    ...tokens, span: month ? 'last' : '30',
    days: cost.map((n, i) => ({ day: later(first, { days: i }), tokens: (month ? (i < 10 ? 4 : 3) : daily[i] ?? 0) * M, ...priced(n) })),
    previous: cost.map((_, i) => ({ day: later(first, { days: i - 30 }), tokens: (i < 10 ? 4 : 3) * M, ...priced(month ? 25 : i < 10 ? 34 : 33) })),
    agents: crew.map((person, who) => {
      const group = rows.filter((r) => r.who === who)
      return { ...person, model: group[0]?.model ?? null, counts: group.length ? together(group) : null }
    }),
    projects: [
      { name: 'First project', counts: together(rows.filter((r) => !r.issues.includes(-1))) },
      { name: 'No project', counts: together(rows.filter((r) => r.issues.includes(-1))) },
    ],
    models: [...new Set(rows.map((r) => r.model))].map((name) => ({ name, counts: together(rows.filter((r) => r.model === name)) })),
    accounts: tokens.accounts.slice(0, 3).map((account, i) => ({ ...account, counts: together(rows.filter((r) => r.account === i)) })),
    programs: tokens.programs.map((program, i) => i >= 2 ? program : { ...program, counts: together(rows.filter((r) => (r.account === 2) === (i === 1))) }),
    issues: tokens.issues.flatMap((item) => {
      const group = issue(Number(item.id.slice(4)))
      return group ? [{ ...item, ...group }] : []
    }).sort((a, b) => b.tokens - a.tokens),
    other_issues: { more: 0, issues: 37, tokens: 0, sessions: 0, ...issue(0) },
    no_issue: issue(-1),
    would_have_cost: { dollars: month ? 900 : 1200, without: month ? ['Haiku'] : [] },
    spent: { reported: month ? 60 * M : 115_600_000, estimated: month ? 0 : 2_800_000, unknown: 0 },
    sources: [['Anthropic', '#anthropic', first, null], month ? ['OpenRouter', '#list', first, 'GPT'] : ['OpenAI', '#openai', first, null]],
  }
}

const recent = atPrices(false)
const lastMonth = atPrices(true)

function ExamplePrice(props: PlanProps) {
  const [cents, set] = useState<number | null>(props.account.key === '1' && /^(UsageAtPrices|UsageIssues)/.test(new URLSearchParams(window.location.search).get('show') ?? '') ? 20000 : null)
  return <PlanPrice {...props} cents={cents} onPrice={(to, then) => { set(to); then() }} initialText={props.account.key === '2' && new URLSearchParams(window.location.search).get('show') === 'UsageAtPricesPlan' ? '100' : undefined} />
}

const folders = [{ program: 'Claude', folder: '~/.claude/projects' }, { program: 'Codex', folder: '~/.codex/sessions' }]
const notCounting: NotCounting = { folders, counted_before: false }

let next = 1
const behind = (count: number): Behind => ({ count, issues: Array.from({ length: count }, () => `TST-${String(next++)}`) })
const FINISHED = [1, 0, 0, 1, 2, 1, 2, 2, 0, 0, 1, 2, 1, 3, 2, 0, 0, 1, 2, 1, 3, 1, 0, 0, 2, 1, 3, 1, 2, 6]
const OPENED = [3, 1, 0, 2, 1, 0, 2, 1, 0, 1, 3, 1, 0, 2, 1, 0, 1, 2, 1, 0, 1, 2, 0, 1, 1, 2, 1, 3, 2, 3]
const DID = [[3, 4, 0, 26], [8, 3, 1, 48], [6, 2, 1, 35], [4, 2, 0, 21], [4, 2, 1, 29], [5, 8, 0, 33], [2, 1, 0, 18], [7, 4, 1, 22], [2, 1, 0, 8]] as const
const stats: WorkStats = {
  span: '30',
  // Three fewer by new and finished. But five were opened again, and three canceled ones were
  // never finished: five more are open than a month ago.
  open_before: 12,
  open_now: 17,
  days: FINISHED.map((finished, i) => ({ day: dayBefore(29 - i), finished: behind(finished), opened: behind(OPENED[i] ?? 0) })),
  finished: behind(41),
  opened: behind(38),
  agents: crew.map((agent, i) => {
    const [finished, checked, sent_back, long] = DID[i] ?? [0, 0, 0, 0]
    return { ...agent, finished: behind(finished), checked: behind(checked), sent_back: behind(sent_back), at_work: long * HOUR }
  }),
  projects: ([['Project A', 'prog', 14, 8, 2, 96], ['Project B', 'rev', 1, 11, 0, 52], ['Project C', 'check', 1, 13, 0, 58], ['Project D', 'done', 1, 9, 0, 34]] as const).map(
    ([name, color, open, finished, overdue, long], i) => ({ id: i + 1, name, color, open: behind(open), finished: behind(finished), overdue: behind(overdue), at_work: long * HOUR })),
  waited: { half: 35 * MINUTE, longest: [{ id: 'TST-6', title: 'Undo anything an agent did', took: 27 * HOUR }] },
  took: { half: 160 * MINUTE, longest: [{ id: 'TST-32', title: 'Save a full copy first', took: 19 * HOUR }, { id: 'TST-29', title: 'End a claim with a handoff', took: 14 * HOUR }] },
  // All three times on the same issue.
  stuck: { times: { count: 3, issues: ['TST-32'] }, longest: { id: 'TST-32', lasted: 130 * MINUTE } },
  checks: { passed: behind(25), sent_back: behind(4), open: behind(3) },
}
const nothing = behind(0)
const noStats: WorkStats = {
  ...stats,
  days: stats.days.map(({ day }) => ({ day, finished: nothing, opened: nothing })),
  finished: nothing,
  opened: nothing,
  agents: crew.slice(0, 2).map((agent) => ({ ...agent, finished: nothing, checked: nothing, sent_back: nothing, at_work: null })),
  projects: [],
  waited: null,
  took: null,
  stuck: { times: nothing, longest: null },
  checks: { passed: nothing, sent_back: nothing, open: nothing },
}
/** Three years, with days on which nothing was counted. */
const long: Tokens = {
  ...tokens,
  days: Array.from({ length: 1096 }, (_, i) => ({ day: dayBefore(1095 - i), tokens: i % 90 < 14 ? null : ((i * 7919) % 900) * K })),
}

/** `then`: what the accounts answer when a test says that the server says something new. */
function Plans({ of, with: counted, asking = [], then = of }: { of: PlanAccount[]; with: Tokens | NotCounting | null; asking?: string[]; then?: PlanAccount[] }) {
  const [span, setSpan] = useState<Period>(counted === lastMonth ? 'last' : '30')
  const [unit, setUnit] = useState<Unit>(counted === lastMonth || counted === recent ? 'prices' : 'tokens')
  const [by, setBy] = useState<Way>(counted === lastMonth ? 'model' : new URLSearchParams(window.location.search).get('show') === 'UsageIssues' ? 'issue' : 'agent')
  const [dates, setDates] = useState({ from: '2026-11-19', to: '2026-12-18' })
  const [asTable, setAsTable] = useState(false)
  const [now, setNow] = useState(counted)
  const [accounts, setAccounts] = useState(of)
  const [isTurningOff, setTurningOff] = useState(false)
  // The numbers for another span come a moment later, as from the server. With `&hold=1` they
  // come when a test says so.
  const holds = new URLSearchParams(window.location.search).has('hold')
  const chosen = useRef(span)
  const [come] = useState(() => () => { setNow((had) => {
    if (!had || !('days' in had)) return had
    if (chosen.current === 'last') return lastMonth
    if (chosen.current === '30' && (counted === recent || counted === lastMonth)) return recent
    return { ...had, span: chosen.current }
  }) })
  const turnOff = () => { setTurningOff(false); setNow({ folders, counted_before: true }) }
  const goOn = useEffectEvent(() => {
    come()
    setAccounts(then)
    if (isTurningOff) turnOff()
  })
  useEffect(() => {
    chosen.current = span
  }, [span])
  useEffect(() => {
    const go = () => { goOn() }
    window.addEventListener('gallery-next', go)
    return () => { window.removeEventListener('gallery-next', go) }
  }, [])
  const off = use(ServerAway)
  // Asking again refreshes every eligible account at once.
  const ask = () => {
    called('onAsk')
    setAccounts(accounts.map((one) => (one.answer.kind === 'no_answer'
      ? { ...one, answer: { kind: 'limits', at: Date.now(), limits: [limit('This week', 33, clock(3, 19))] } }
      : one)))
  }
  return (
    <Usage
      accounts={accounts}
      asking={asking}
      onAsk={accounts.length ? ask : undefined}
      accountsHref="#accounts"
      plansHref="/gallery.html?only=usage&show=Usage"
      workHref="/gallery.html?only=usage&show=UsageWork"
      onShowIssues={(issues, title) => { called('onShowIssues', `${title}: ${issues.join(', ')}`) }}
      issueHref={(id) => `#${id}`}
      tokens={now}
      dates={dates}
      onDates={(from, to) => { setDates({ from, to }) }}
      unit={unit}
      onUnit={setUnit}
      Price={ExamplePrice}
      by={by}
      onBy={setBy}
      asTable={asTable}
      onAsTable={setAsTable}
      span={span}
      onSpan={(to) => { setSpan(to); if (!holds) setTimeout(come, 300) }}
      onCount={(...given: unknown[]) => { called('onCount', given.length); setNow({ ...tokens, span }) }}
      onStopCounting={() => { called('onStopCounting'); if (holds) setTurningOff(true); else turnOff() }}
      isTurningOff={isTurningOff}
      off={off}
    />
  )
}

function Work({ of, waiting, stuck }: { of: WorkStats | null; waiting: number; stuck?: WorkNow['stuck'] }) {
  const [span, setSpan] = useState<Span>('30')
  const [asTable, setAsTable] = useState(false)
  const [now, setNow] = useState(of)
  // As for the tokens: the numbers of another span come a moment later, or when a test says so.
  const holds = new URLSearchParams(window.location.search).has('hold')
  const chosen = useRef(span)
  const [come] = useState(() => () => { setNow((had) => had && { ...had, span: chosen.current }) })
  useEffect(() => {
    chosen.current = span
  }, [span])
  useEffect(() => {
    window.addEventListener('gallery-next', come)
    return () => { window.removeEventListener('gallery-next', come) }
  }, [come])
  const off = use(ServerAway)
  return (
    <UsageWork
      now={{ waiting, oldest: waiting > 0 ? clock(-1, 16) : null, stuck: stuck ?? (waiting > 0 ? [{ agent: 'agent-e', issue: 'TST-21' }] : []) }}
      stats={now}
      asTable={asTable}
      onAsTable={setAsTable}
      span={span}
      onSpan={(to) => { setSpan(to); if (!holds) setTimeout(come, 300) }}
      issueHref={(id) => `#${id}`}
      waitingHref="#waiting"
      plansHref="/gallery.html?only=usage&show=Usage"
      workHref="/gallery.html?only=usage&show=UsageWork"
      onShowIssues={(issues, title) => { called('onShowIssues', `${title}: ${issues.join(', ')}`) }}
      off={off}
    />
  )
}

/** As long as the core lets a name be, without a place to break it. */
const longName = (begin: string) => begin + 'n'.repeat(100 - begin.length)
const longCrew = crew.slice(0, 3).map((agent, i) => ({ ...agent, name: longName(`agent-${String(i)}-`) }))
const longAccounts: PlanAccount[] = [
  { ...plan('1', longName('Account-'), longName('Program-'), longCrew, [limit(longName('Limit-'), 100, clock(3, 19)), limit('5 hours', 91, START + 2 * HOUR, START + HOUR)]),
    working: { agents: longCrew.map(({ name }) => name), issues: ['TST-14'] } },
  { ...plan('2', longName('Other-'), longName('Program-'), longCrew.slice(0, 1), []), answer: { kind: 'used_model', at: ASKED, shows: '/usage', last: null } },
]
const longTokens: Tokens = {
  ...tokens,
  agents: longCrew.map((agent) => ({ ...agent, model: longName('Model-'), counts: counts(2900, 520, 38, 22) })),
  programs: [{ name: longName('Program-'), counts: counts(10_700, 2160, 144, 99) }],
  models: [{ name: longName('Model-'), counts: counts(8000, 1610, 109, 68) }],
  counted_programs: [longName('Program-')],
  would_have_cost: { dollars: 198, without: [longName('Model-')] },
  paid_in_span: [longName('Program-')],
}
const longStats: WorkStats = {
  ...stats,
  agents: stats.agents.slice(0, 3).map((agent, i) => ({ ...agent, name: longCrew[i]?.name ?? '' })),
  projects: stats.projects.slice(0, 1).map((project) => ({ ...project, name: longName('Project-') })),
}

/** By the names of the drawings. Those with others have no drawing. */
const states: Record<string, ReactNode> = {
  UsageAtPrices: <Plans of={accounts} with={recent} />,
  UsageAtPricesDark: <Plans of={accounts} with={recent} />,
  UsageAtPricesSmall: <Plans of={accounts} with={recent} />,
  UsageAtPricesPlan: <Plans of={accounts} with={recent} />,
  UsageAtPricesMonth: <Plans of={accounts} with={lastMonth} />,
  UsageIssues: <Plans of={accounts} with={recent} />,
  Usage: <Plans of={accounts} with={tokens} />,
  UsageTrouble: <Plans of={troubled} then={troubled.map((one) => (one.id === '2' ? { ...one, answer: { kind: 'used_model', at: START, shows: '/usage', last: null } } : one))} with={{ ...tokens, paid_in_span: ['Codex'] }} />,
  UsageEmpty: <Plans of={accounts} then={[]} with={notCounting} />,
  UsageOdd: <Plans of={odd} with={tokens} />,
  UsageLong: <Plans of={[one, { ...two, answer: { kind: 'limits', at: ASKED, limits: [limit('A limit that nobody knew before', 104.4, null), limit('5 hours', 0.4, START - HOUR)] } }, { ...gemini, answer: { kind: 'asking' } }]} with={{ ...long, is_reading: true, files: { read: 1200, of: 4300 }, no_agent: counts(900, 160, 11, 9), missing: [{ program: 'Claude', not_read: 2, not_understood: 1 }], would_have_cost: null }} />,
  UsageNobody: <Plans of={[]} with={null} />,
  UsageMixed: <Plans of={mixed} with={tokens} asking={['2']} />,
  UsageNames: <Plans of={longAccounts} with={longTokens} />,
  UsageWorkNames: <Work of={longStats} waiting={4} stuck={longCrew.map(({ name }, i) => ({ agent: name, issue: `TST-${String(21 + i)}` }))} />,
  UsageWork: <Work of={stats} waiting={4} />,
  UsageWorkLong: <Work of={{ ...stats, days: Array.from({ length: 1096 }, (_, i) => ({ day: dayBefore(1095 - i), finished: behind(i % 5 === 0 ? 1 : 0), opened: behind(i % 7 === 0 ? 1 : 0) })) }} waiting={0} />,
  UsageWorkNothing: <Work of={noStats} waiting={0} />,
  ...fileStates,
}

const PAGE = '/gallery.html?only=usage&show='

/** `gallery.html?only=usage&show=UsageWork`: one screen as big as the window, with an empty
    place where the sidebar goes. Without `show` a list of them. */
export function Screens() {
  const asked = new URLSearchParams(window.location.search)
  const show = asked.get('show')
  useEffect(() => {
    if (show === 'UsageAtPricesSmall') document.querySelector('.tokens-all')?.scrollIntoView()
  }, [show])
  useLook({ theme: asked.get('theme') ?? usualLook.theme, mode: asked.get('mode') === 'dark' || show === 'UsageAtPricesDark' ? 'dark' : 'light', font: usualLook.font })
  const [isLeft, setLeft] = useState(false)
  // The tests say when somebody goes to another page.
  useEffect(() => {
    const leave = () => { setLeft(true) }
    window.addEventListener('gallery-leave', leave)
    return () => { window.removeEventListener('gallery-leave', leave) }
  }, [])
  const state = isLeft ? undefined : states[asked.get('show') ?? '']
  if (!state) {
    return <NamesPage unknown={isLeft ? undefined : asked.get('show')} names={Object.keys(states).map((name) => ({ name, href: `${PAGE}${name}` }))} />
  }
  return (
    <div className="gallery-window">
      <ServerAway value={asked.has('off') ? 'Unavailable while Nonlinear isn’t responding' : undefined}>
        <main tabIndex={-1}>{state}</main>
      </ServerAway>
      <Toasts />
    </div>
  )
}
