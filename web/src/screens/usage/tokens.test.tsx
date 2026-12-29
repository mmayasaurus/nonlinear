import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import type { Counts, NotCounting, Span, Tokens as Counted } from '../usage-and-files.ts'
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
  issues: [],
  other_issues: null,
  no_issue: null,
  counted_programs: ['Claude', 'Codex'],
  would_have_cost: 198,
  paid_in_span: [],
  is_reading: false,
  files: null,
  missing: [],
}
const nothing = () => undefined
const says = (tokens: Counted | NotCounting | null, span: Span = '7', shownAbove: string[] = [], off?: string, by: Way = 'agent') =>
  renderToStaticMarkup(
    <Tokens tokens={tokens} span={span} onSpan={nothing} by={by} onBy={nothing} asTable={false} onAsTable={nothing} onCount={nothing} onStopCounting={nothing} issueHref={() => '#'} shownAbove={shownAbove} off={off} />,
  )
    .replace(/<svg.*?<\/svg>/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, '’')
    .replace(/\s+/g, ' ')

test('the sum says on how many days it was counted, if not on all', () => {
  expect(says(some)).toContain('Read and written by your agents on Claude and Codex: 2.8 million in 7 days')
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
  // "How far back" stays meanwhile, and also while nothing has come yet.
  expect(page).toContain('90 days All All Counting…')
  expect(says(null)).toContain('90 days All All Counting…')
})

test('while Nonlinear doesn’t answer, numbers that aren’t here say so, and those that are stay', () => {
  const away = says(some, '30', [], 'Not now')
  expect(away).toContain('Nonlinear doesn’t answer, so these numbers can’t come now. They come once it does.')
  expect(away).not.toContain('Counting…')
  expect(says(some, '7', [], 'Not now')).toContain('2.8 million in 7 days')
})

test('what it would have cost: who was paid for at any time in the span, not who is now', () => {
  expect(says(some)).toContain('At the prices for paid keys this would have been $198. You didn’t pay that: it is in your plans.')
  expect(says({ ...some, paid_in_span: ['Codex'] })).toContain('this would have been $198. Codex ran on a paid key in this time, so that part was paid. The rest is in your plans.')
  // The server can't say who was paid for then. So nothing is said about it.
  const unknown = says({ ...some, paid_in_span: null })
  expect(unknown).toContain('this would have been $198.')
  expect(unknown).not.toContain('pay')
  expect(says({ ...some, would_have_cost: null })).not.toContain('$')
})

test('read stands under Read and written under Written, and what is still coming is said', () => {
  expect(says(some)).toContain('Agent Model Read Written Read again Sessions agent-a Opus 2.0M 800K 5.0M 9')
  expect(says(some)).not.toContain('still being read')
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
  expect(none).toContain('No program’s files are read now.')
  const off = says({ folders: [], counted_before: false })
  expect(off).toContain('None of your programs writes down its sessions where Nonlinear knows to look.')
  expect(off).not.toMatch(/\bwrites? down every session/)
})

test('counting that was turned off again says that the numbers are kept', () => {
  const folders = [{ program: 'Claude', folder: '~/.claude/projects' }]
  expect(says({ folders, counted_before: false })).toContain('Nothing is counted yet')
  const off = says({ folders, counted_before: true })
  expect(off).toContain('Counting is off')
  expect(off).toContain('What was counted until now is kept, and shows again when you turn it on.')
  expect(says(some)).toContain('Stop counting')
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
  expect(page).toContain('Account Read Written Read again Sessions Claude 2.0M 800K 0 1 For work Nothing in these 7 days Gemini Not counted')
  expect(page).toContain('Not counted: only the files of Claude and Codex are read. The plan of Gemini is shown above.')
  expect(says({ ...some, span: 'all' }, 'all', [], undefined, 'account')).toContain('For work Nothing until now')
})

test('what couldn’t be read is said, and of which program', () => {
  const missing = [{ program: 'Claude', not_read: 2, not_understood: 1 }, { program: 'Codex', not_read: 0, not_understood: 3 }]
  const page = says({ ...some, missing })
  expect(page).toContain('2 files or folders and 1 line of Claude couldn’t be read, so its numbers can be too low.')
  expect(page).toContain('3 lines of Codex couldn’t be read')
})

test('no word is explained in the open', () => {
  expect(says(some)).not.toContain('Pieces of words')
  expect(says(some)).not.toContain('is text kept from a moment before')
})
