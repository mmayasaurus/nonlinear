import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, expect, test, vi } from 'vitest'
import type { Behind, Span, WorkNow, WorkStats } from '../usage-and-files.ts'
import { inWeek, UsageWork } from './work.tsx'

const now = new Date(2026, 11, 26, 14, 46).getTime()
beforeAll(() => {
  vi.useFakeTimers({ now })
})
afterAll(() => {
  vi.useRealTimers()
})

const MINUTE = 60_000
const HOUR = 60 * MINUTE
let next = 1
const behind = (count: number): Behind => ({ count, issues: Array.from({ length: count }, () => `TST-${String(next++)}`) })
const agent = (name: string, finished: number, checked: number, sent_back: number, hours: number) =>
  ({ name, portrait: null, finished: behind(finished), checked: behind(checked), sent_back: behind(sent_back), at_work: hours * HOUR })
const stats: WorkStats = {
  span: '7',
  days: Array.from({ length: 7 }, (_, i) => ({ day: `2026-12-${String(20 + i)}`, finished: behind(i === 6 ? 6 : 1), opened: behind(i === 6 ? 3 : 0) })),
  finished: behind(41),
  opened: behind(38),
  open_before: 10,
  open_now: 15,
  // The crew's order. agent-c finished the most, and still isn't first.
  agents: [agent('agent-a', 3, 4, 0, 26), agent('agent-b', 8, 3, 1, 48), agent('agent-c', 9, 2, 5, 35)],
  projects: [{ id: 1, name: 'Project A', color: 'prog', open: behind(14), finished: behind(8), overdue: behind(2), at_work: 96 * HOUR }],
  waited: { half: 35 * MINUTE, longest: [{ id: 'TST-6', title: 'Undo', took: 27 * HOUR }] },
  took: { half: 160 * MINUTE, longest: [{ id: 'TST-32', title: 'Save a full copy first', took: 19 * HOUR }] },
  stuck: { times: { count: 3, issues: ['TST-32'] }, longest: { id: 'TST-32', lasted: 130 * MINUTE } },
  checks: { passed: behind(25), sent_back: behind(4), open: behind(3) },
}
const nothing = () => undefined
const quiet: WorkNow = { waiting: 0, oldest: null, stuck: [] }
const drawn = (of: WorkStats | null, span: Span = '7', at: WorkNow = quiet, off?: string) =>
  renderToStaticMarkup(
    <UsageWork now={at} stats={of} span={span} onSpan={nothing} asTable={false} onAsTable={nothing} issueHref={(id) => `#${id}`} waitingHref="#waiting" onShowIssues={nothing} plansHref="#plans" workHref="#work" off={off} />,
  )
const says = (...given: Parameters<typeof drawn>) =>
  drawn(...given).replace(/<svg.*?<\/svg>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, '’').replace(/\s+/g, ' ')

test('whether the pile got bigger is said by how many issues were open then and now', () => {
  // 38 new and 41 finished would be 3 fewer. But issues are also canceled and opened again.
  expect(says(stats)).toContain('The pile got bigger: 5 more issues are open')
  expect(says({ ...stats, open_before: 15, open_now: 14 })).toContain('The pile got smaller: 1 fewer issue is open')
  expect(says({ ...stats, open_now: 10 })).toContain('As many issues are open as before')
  // The server doesn't say. Then the page doesn't either.
  expect(says({ ...stats, open_before: null })).not.toMatch(/pile|as before/)
})

test('agents stand in the crew’s order, never ranked, and each number stands under its own head', () => {
  const page = says(stats)
  expect(page).toContain('By agent Finished Checked Sent back At work agent-a 3 4 0 26 hr agent-b 8 3 1 48 hr agent-c 9 2 5 35 hr')
  expect(page).toContain('By project Open Finished Overdue At work Project A 14 8 2 96 hr')
  expect(page).toContain('41 finished')
  expect(page).toContain('38 new')
})

test('how long things took, who was stuck, and what was checked', () => {
  const page = says(stats, '7', { waiting: 2, oldest: now - HOUR, stuck: [{ agent: 'agent-a', issue: 'TST-1' }, { agent: null, issue: 'TST-2' }, { agent: 'agent-c', issue: 'TST-3' }, { agent: 'agent-d', issue: 'TST-4' }] })
  expect(page).toContain('Half of your answers came within 35 min . The longest took 1 day 3 hr, for TST-6 .')
  expect(page).toContain('Half of them were done within 2 hr 40 min of being claimed.')
  expect(page).toContain('The longest was TST-32 , for 2 hr 10 min.')
  expect(page).toContain('agent-a is stuck on TST-1 . Somebody is stuck on TST-2 . 2 more are stuck.')
  expect(page).toContain('25 passed the first time')
  expect(page).toContain('4 were sent back')
  expect(page).toContain('3 still to check')
  // The bar under "Checks" has three parts, as wide as their numbers: 25, 4 and 3 of 32.
  expect(drawn(stats)).toContain('data-part="sent_back" x="78.125%"')
  expect(drawn(stats)).toContain('data-part="open" x="90.625%"')
})

test('a number with fewer issues behind it than it says tells so', () => {
  const page = drawn(stats)
  // Stuck three times, and all three on one issue.
  expect(page).toContain('aria-label="3 times stuck, on 1 issue: show it"')
  expect(page).toContain('aria-label="41 finished, show the issues"')
  expect(says(stats)).toContain('Press a number of issues to see them.')
})

test('a week lists each issue once', () => {
  const day = (finished: string[], opened: string[]) => ({ day: '', finished: { count: finished.length, issues: finished }, opened: { count: opened.length, issues: opened } })
  // Finished, sent back and finished again, three times in one week.
  expect(inWeek([day(['TST-5'], ['TST-9']), day(['TST-5', 'TST-6'], []), day(['TST-5'], ['TST-9'])], 'finished')).toEqual({ count: 4, issues: ['TST-5', 'TST-6'] })
})

test('numbers for another span than the one that is chosen are never shown under its name', () => {
  const page = says(stats, '30')
  expect(page).toContain('The last 30 days')
  expect(page).toContain('Counting…')
  expect(page).not.toContain('41 finished')
  expect(page).not.toContain('pile')
})

test('while Nonlinear doesn’t answer, numbers that aren’t here say so, and those that are stay', () => {
  const away = says(stats, '30', quiet, 'Not now')
  expect(away).toContain('Nonlinear doesn’t answer, so these numbers can’t come now. They come once it does.')
  expect(away).not.toContain('Counting…')
  expect(says(stats, '7', quiet, 'Not now')).toContain('41 finished')
})
