import { expect, test } from 'vitest'
import type { StatusView } from '../../wire/StatusView.ts'
import { formatStatusTime, statusSpans, waitedInline } from './in-statuses.ts'

const statuses: readonly StatusView[] = [
  { id: 10, name: 'Backlog', kind: 'backlog', hidden: false },
  { id: 11, name: 'To do', kind: 'todo', hidden: false },
  { id: 12, name: 'In progress', kind: 'progress', hidden: false },
  { id: 13, name: 'In review', kind: 'review', hidden: false },
  { id: 14, name: 'Done', kind: 'done', hidden: false },
]

test('statusSpans follows team status order and puts the present status last', () => {
  // Moved Backlog -> In progress -> In review -> back to To do (current).
  const entries: [number, number][] = [
    [13, 3_600_000],
    [10, 86_400_000],
    [11, 120_000],
    [12, 2 * 86_400_000],
  ]
  expect(statusSpans(entries, statuses, 11)).toEqual([
    { id: 10, name: 'Backlog', kind: 'backlog', ms: 86_400_000, isCurrent: false },
    { id: 12, name: 'In progress', kind: 'progress', ms: 2 * 86_400_000, isCurrent: false },
    { id: 13, name: 'In review', kind: 'review', ms: 3_600_000, isCurrent: false },
    { id: 11, name: 'To do', kind: 'todo', ms: 120_000, isCurrent: true },
  ])

  // An issue never in any other status shows its one line as current.
  expect(statusSpans([[10, 0]], statuses, 10)).toEqual([
    { id: 10, name: 'Backlog', kind: 'backlog', ms: 0, isCurrent: true },
  ])
})

test('statusSpans falls back to another team’s status and formats durations plainly', () => {
  const otherTeam: StatusView = { id: 25, name: 'Triage', kind: 'backlog', hidden: false }
  const spans = statusSpans([[25, 1_800_000], [12, 3 * 86_400_000]], statuses, 12, [...statuses, otherTeam])
  expect(spans.map(({ name, isCurrent }) => [name, isCurrent])).toEqual([
    ['Triage', false],
    ['In progress', true],
  ])
  expect(formatStatusTime(0)).toBe('under 1 min')
  expect(formatStatusTime(3 * 86_400_000)).toBe('3 days')
  expect(waitedInline(Date.parse('2026-12-26T12:00Z'), '2026-12-26')).toBe('today')
  expect(waitedInline(Date.parse('2026-12-23T12:00Z'), '2026-12-26')).toBe('3 days')
})
