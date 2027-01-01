import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import type { Counts, NotCounting, Span, Tokens as Counted } from '../usage-and-files.ts'
import { later } from '../../parts/days.ts'
import { compare, monthsShown, periodDates, PlanPrice, type PlanProps, type Unit } from './at-prices.tsx'
import { Tokens, type Way } from './tokens.tsx'

const now = new Date(2026, 11, 26, 14, 46).getTime()
beforeAll(() => {
  vi.useFakeTimers({ now })
})
afterAll(() => {
  vi.useRealTimers()
})

const K = 1_000
const counts = (read: number, written: number, read_again = 0, sessions = 1): Counts => ({ read: read * K, written: written * K, read_again, sessions })
const day = (i: number, tokens: number | null) => ({ day: `2026-12-${String(i + 1).padStart(2, '0')}`, tokens })
const some: Counted = {
  span: '7',
  days: [100, 200, 300, 400, 500, 600, 700].map((much, i) => day(i, much * K)),
  agents: [{ name: 'agent-a', portrait: null, model: 'Opus', counts: counts(2000, 800, 5_000_000, 9) }],
  programs: [{ name: 'Claude', counts: counts(2000, 800) }, { name: 'Gemini', counts: null }, { name: 'GLM', counts: null }],
  no_agent: null,
  accounts: [{ key: '1', name: 'Claude', counts: counts(2000, 800) }, { key: '2', name: 'For work', counts: counts(0, 0, 0, 0) }, { key: '3', name: 'Gemini', counts: null }],
  models: [{ name: 'Opus', counts: counts(2000, 800) }],
  projects: [],
  issues: [],
  other_issues: null,
  no_issue: null,
  counted_programs: ['Claude', 'Codex'],
  would_have_cost: { dollars: 198, without: [] },
  paid_in_span: [],
  is_reading: false,
  files: null,
  missing: [],
}
const nothing = () => undefined
const Price = (props: PlanProps) => <PlanPrice {...props} cents={null} onPrice={nothing} />
const says = (tokens: Counted | NotCounting | null, span: Span = '7', shownAbove: string[] = [], off?: string, by: Way = 'agent', unit: Unit = 'tokens', asTable = false) =>
  renderToStaticMarkup(
    <Tokens unit={unit} onUnit={nothing} Price={Price} tokens={tokens} span={span} onSpan={nothing} by={by} onBy={nothing} asTable={asTable} onAsTable={nothing} onCount={nothing} onStopCounting={nothing} issueHref={() => '#'} shownAbove={shownAbove} off={off} />,
  )
    .replace(/<svg.*?<\/svg>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, '’')
    .replace(/\s+/g, ' ')

test('the sum says on how many days it was counted, if not on all', () => {
  expect(says(some)).toContain('Read and written by your agents on Claude and Codex: 2.8 million in 7 days')
  expect(says({ ...some, span: 'all' }, 'all')).toContain('There’s no earlier period to compare with.')
  // Two of seven days were counted. A day that wasn't is no day with nothing.
  const few = { ...some, days: some.days.map((one, i) => (i === 1 || i === 3 ? one : { ...one, tokens: null })) }
  expect(says(few)).toContain(': 600,000 on the 2 days that were counted, of 7')
  expect(says({ ...some, days: some.days.map((one) => ({ ...one, tokens: null })) })).toContain('Nothing was counted on these days.')
  expect(says({ ...some, span: 'all' }, 'all')).toContain(': 2.8 million since the first day that was counted')
})

test('numbers for another span than the one that is chosen are never shown under its name', () => {
  // The store still has the numbers of 7 days, and 30 days are chosen.
  const page = says(some, '30')
  expect(page).toContain('Counting…')
  expect(page).not.toContain('2.8 million')
  expect(page).not.toContain('in 30 days')
  // "Date range" stays meanwhile, and also while nothing has come yet.
  expect(page).toContain('Last month Last month Custom Custom Counting…')
  expect(says(null)).toContain('Last month Last month Custom Custom Counting…')
})

test('while Nonlinear doesn’t answer, numbers that aren’t here say so, and those that are stay', () => {
  const away = says(some, '30', [], 'Not now')
  expect(away).toContain('Nonlinear isn’t responding. The numbers will appear when it reconnects.')
  expect(away).not.toContain('Counting…')
  expect(says(some, '7', [], 'Not now')).toContain('2.8 million in 7 days')
})

test('what it would have cost keeps unknown models beside the subtotal', () => {
  const mixed = { ...some, would_have_cost: { dollars: 198, without: ['model-b', 'model-c'] } }
  expect(says({ ...some, sources: [['Anthropic', '#prices', '2026-12-30', null]], earlier_prices: ['2026-12-30'] })).toContain('Days before')
  expect(says(mixed, '7', [], undefined, 'model', 'prices')).toMatch(/\$198 .*model-b and model-c are excluded from the estimate because their prices are unavailable\./)
  expect(says({ ...some, would_have_cost: { dollars: null, without: ['model-b'] } })).toContain('model-b is excluded from the estimate because its price is unavailable.')
  const empty = { ...some, would_have_cost: null, accounts: [], agents: [], models: [], programs: [] }
  const zero = { ...empty, days: [{ ...day(0, 0), would_have_cost: { micros: 0, partial: false } }] }
  expect(says(zero, '7', [], undefined, 'model', 'prices')).toContain('$0.00')
  const unknown = says({ ...empty, days: [day(0, null)] }, '7', [], undefined, 'model', 'prices')
  expect(unknown).toContain('Not counted')
  expect(unknown).not.toMatch(/\$|Price unavailable/)
})

test('read stands under Read and written under Written, and what is still coming is said', () => {
  expect(says(some)).toContain('Agent Model Read Written Read again Sessions Estimated API cost agent-a Opus 2.0M 800K 5.0M 9')
  expect(says(some)).not.toMatch(/still being read|Pieces of words|is text kept from a moment before/)
  expect(says({ ...some, is_reading: true })).toContain('Older files are still being read, so these numbers will grow.')
  expect(says({ ...some, is_reading: true, files: { read: 1200, of: 4300 } })).toContain('will grow. 1,200 of 4,300 files are read.')
})

test('which plans stand above is said only of those that do', () => {
  expect(says(some, '7', ['Claude', 'Gemini'])).toContain('Only the files of Claude and Codex are read. The plan of Gemini is shown above.')
  // Nobody can ask GLM, so nothing of it stands above.
  expect(says(some, '7', ['Claude'])).not.toContain('shown above')
})

test('nobody to count leaves no hole in a sentence', () => {
  const none = says({ ...some, counted_programs: [] })
  expect(none).toContain('Read and written by your agents: 2.8 million in 7 days')
  expect(none).toContain('Nonlinear isn’t reading any program’s files.')
  const off = says({ folders: [], counted_before: false })
  expect(off).toContain('Nonlinear couldn’t find session files in the locations it checks for your programs.')
  expect(off).not.toMatch(/\bwrites? down every session/)
})

test('if the days and a table add up to different sums, the page says by how much', () => {
  expect(says(some)).not.toContain('add up')
  const less = { ...some, agents: some.agents.map((agent) => ({ ...agent, counts: counts(1500, 800) })) }
  expect(says(less)).toContain('The days add up to 2.8 million and this table to 2.3 million: 500,000 less.')
})

test('what nobody in the crew read stands in its own line, so the table comes to the same as the days', () => {
  const agents = some.agents.map((agent) => ({ ...agent, counts: counts(1500, 800) }))
  const page = says({ ...some, agents, no_agent: counts(400, 100, 7_000, 2) })
  expect(page).toContain('Nobody in the crew 400K 100K 7K 2')
  // And then it isn't said that all of it was the agents'.
  expect(page).toContain('Read and written on Claude and Codex: 2.8 million in 7 days')
  expect(page).not.toContain('add up')
})

test('by account: one with nothing says so, and one that nobody reads isn’t counted', () => {
  const page = says(some, '7', ['Gemini'], undefined, 'account')
  expect(page).toContain('Account Read Written Read again Sessions Estimated API cost Claude 2.0M 800K 0 1 Price unavailable For work No usage in the past 7 days Gemini Not counted')
  expect(page).toContain('Not counted: only the files of Claude and Codex are read. The plan of Gemini is shown above.')
  expect(says({ ...some, span: 'all' }, 'all', [], undefined, 'account')).toContain('For work No usage yet')
})

test('what couldn’t be read is said, and of which program', () => {
  const missing = [{ program: 'Claude', not_read: 2, not_understood: 1 }, { program: 'Codex', not_read: 0, not_understood: 3 }]
  const page = says({ ...some, missing })
  expect(page).toContain('2 files or folders and 1 line of Claude couldn’t be read, so its numbers can be too low.')
  expect(page).toContain('3 lines of Codex couldn’t be read')
})

test('switching_units_keeps_every_group_in_step_with_the_days', () => {
  const price = (dollars: number) => ({ micros: dollars * 1e6, partial: false })
  const priced = { ...counts(2000, 800, 5_000_000), would_have_cost: price(28) }
  const group = { name: 'model-a', counts: priced }
  const usage: Counted = {
    ...some, days: some.days.map((d, i) => ({ ...d, would_have_cost: price(i + 1) })),
    agents: [{ ...group, model: 'model-a', portrait: null }], models: [group], programs: [group], accounts: [{ ...group, key: '1' }],
    no_issue: { tokens: 2_800_000, sessions: 1, would_have_cost: price(28) }, would_have_cost: { dollars: 28, without: [] },
  }
  expect(says({ ...usage, projects: [{ ...group, name: 'No project' }] }, '7', [], undefined, 'project', 'prices')).toContain('No project')
  for (const by of ['agent', 'program', 'account', 'model', 'issue'] as const) {
    const tokens = says(usage, '7', [], undefined, by)
    expect(tokens).toContain('2.8M tokens')
    expect(tokens).toContain('Estimated API cost')
    expect(tokens.match(/\$28/g)).toHaveLength(2)
    const chart = says(usage, '7', [], undefined, by, 'prices')
    expect(chart).toContain('Estimated API cost per day')
    expect(chart.match(/\$28/g)).toHaveLength(3)
    const table = says(usage, '7', [], undefined, by, 'prices', true)
    expect(table).toMatch(/\$7 .*\$6 .*\$5 .*\$4 .*\$3 .*\$2 .*\$1 /)
  }
})

test('a_pinned_period_compares_the_same_number_of_days', () => {
  const pinned = '2024-02-29..2024-03-11'
  const dates = periodDates('custom', pinned, '2026-12-31')
  expect(dates).toEqual({ from: '2024-02-29', to: '2024-03-11' })
  expect(periodDates('custom', pinned, '2024-03-01').to).toBe('2024-03-01')
  expect(periodDates('last', '', '2024-03-31')).toEqual({ from: '2024-02-01', to: '2024-02-29' })
  expect(periodDates('custom', '2000-01-01..2026-12-31', '2026-12-31').from).toBe('2026-12-02')
  const before = Array.from({ length: 12 }, (_, i) => ({ day: later(dates.from, { days: i - 12 }), tokens: 5 }))
  const after = before.map((d) => ({ day: later(d.day, { days: 12 }), tokens: 6 }))
  expect(after.at(-1)?.day).toBe(dates.to)
  expect(compare(after, before, 'tokens')).toBe('20% more than the previous 12 days (60)')
  expect(compare(after, before.slice(1), 'tokens')).toBe('')
})

test('a_plan_price_is_optional_and_only_the_days_shown_count', () => {
  expect(says(some)).toContain('Add plan price…')
  const days = Array.from({ length: 30 }, (_, i) => ({ day: later('2026-11-19', { days: i }), tokens: 1 }))
  expect(monthsShown(days)).toBeCloseTo(12 / 30 + 18 / 31)
  expect(monthsShown(days.map((d, i) => i < 2 ? { ...d, tokens: null } : d))).toBeCloseTo(10 / 30 + 18 / 31)
  const account = { name: 'Claude', key: '1', counts: { ...counts(1, 2), would_have_cost: { micros: 600_000_000, partial: false } } }
  const show = renderToStaticMarkup(<PlanPrice account={account} months={monthsShown(days)} cents={20000} onPrice={nothing} />)
  expect(show).toContain('$200 a month')
  expect(show).toContain('API usage would cost about 3 times as much as your plan')
  expect(show).not.toContain('$196')
  expect(renderToStaticMarkup(<PlanPrice account={account} months={monthsShown(days)} countedDays={28} cents={20000} onPrice={nothing} />)).not.toContain('as much as your plan')
})
