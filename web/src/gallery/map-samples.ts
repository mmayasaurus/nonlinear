import type { LinkedRow } from '../screens/map/links.ts'
import type { Known } from '../screens/issues/view.ts'
import { known as usuallyKnown } from './made-up.ts'

// Issues that wait for each other, for the gallery: those of the drawings `PlanMap` and `MapBig`.
// Their today is always the same, so that a picture and a test see the same on any day.

/** The day of the drawings: a Saturday. */
export const today = '2026-12-26'

const [team] = usuallyKnown.teams
/** A second team, for the one issue that isn't of this one. */
export const known: Known = { ...usuallyKnown, teams: team ? [team, { ...team, id: 2, prefix: 'OTH', name: 'Website' }] : [] }

/** Noon there, in the time zone of whoever looks. */
const at = (day: string) => new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), 12).getTime()

function issue(id: string, kind: string, priority: number, title: string, blocked_by: readonly string[] = [], more: Partial<LinkedRow> = {}): LinkedRow {
  const number = Number(id.slice(4))
  return {
    id, team: id.slice(0, 3), title, status: team?.statuses.find((one) => one.kind === kind)?.id ?? 3, status_kind: kind, priority, type: null, area: null,
    project: 1, parent: null, labels: [], owners: [], claim: null, flags: [], done_means: [0, 0], children: [0, 0], files: 0, comments: 0, pulls: [],
    pulls_in_all: 0, due_on: null, order: number, outside: false, created_by: 'owner',
    created_at: at('2026-12-01') + number, status_since: at('2026-12-01') + number, updated_at: at(today), finished_at: null, starts_on: null, began_at: null, blocked_by: [...blocked_by], ...more,
  }
}
const has = (crew: string) => ({
  claim: { crew, kind: 'work', since: at(today), last_heard: at(today), running_quiet: false, ends_at: at(today) + 3_600_000 },
})

export const linkedRows: LinkedRow[] = [
  issue('TST-21', 'progress', 2, 'Bring issues over from another tracker', [], { flags: ['stuck'], starts_on: '2026-12-16', due_on: '2026-12-24', ...has('agent-c') }),
  issue('TST-33', 'progress', 3, 'Bring over closed and archived issues', ['TST-21']),
  issue('TST-34', 'progress', 3, 'Match labels and people to ours', ['TST-33'], { ...has('agent-d') }),
  issue('OTH-12', 'progress', 3, 'Read the export file'),
  issue('TST-35', 'todo', 2, 'Compare both sides and list anything missing', ['TST-34', 'OTH-12']),
  issue('TST-36', 'todo', 3, 'Review the whole import', ['TST-35']),
  issue('TST-19', 'todo', 3, 'Look for duplicates before filing a new issue', ['TST-21']),
  issue('TST-14', 'progress', 1, 'Two agents can’t claim the same issue', [], has('agent-a')),
  issue('TST-17', 'todo', 2, 'Claims expire when an agent goes quiet', ['TST-14']),
  issue('TST-15', 'progress', 2, 'Waiting on you inbox', [], has('agent-b')),
  issue('TST-25', 'backlog', 4, 'A sound when something is done', ['TST-17', 'TST-15']),
  issue('TST-12', 'review', 3, 'Drag a card between columns', [], has('agent-b')),
  issue('TST-23', 'todo', 3, 'Show pull request checks on the card', ['TST-12']),
  ...[
    'Show who read a decision', 'Your look on the phone, too', 'Quiet hours', 'Two more themes', 'Find an issue by its number',
    'Show when an agent was last heard from', 'Say how long a claim has been', 'Name an agent’s branch after its issue',
  ].map((title, i) => issue(`TST-${String(40 + i)}`, 'todo', 3, title)),
]

/** So many issues with so many lines between them, by chance but the same each time. A line never
    leads back, so there is no circle. The last hundred hang together with nothing. */
export function manyLinked(count: number, lines: number): LinkedRow[] {
  let state = 7
  const upTo = (most: number) => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648
    return Math.floor((state / 2_147_483_648) * most)
  }
  const waits = new Map<number, Set<string>>()
  for (let i = 0; i < lines && count > 101; i++) {
    const to = 2 + upTo(count - 101)
    waits.set(to, (waits.get(to) ?? new Set()).add(`TST-${String(Math.max(1, to - 1 - upTo(40)))}`))
  }
  return Array.from({ length: count }, (_, i) => {
    const like = linkedRows[i % linkedRows.length]
    return issue(`TST-${String(i + 1)}`, like?.status_kind ?? 'todo', i % 5, `${like?.title ?? 'An issue'}, number ${String(i + 1)}`, [...(waits.get(i + 1) ?? [])])
  })
}

/** A piece of 512 issues, too many to draw at once: the chain of 11 steps in the drawing `MapBig`,
    and what hangs on the issues around it. */
export function bigPiece(): LinkedRow[] {
  const inDrawing = ['TST-21', 'TST-33', 'TST-34', 'TST-35', 'TST-36', 'TST-19', 'TST-17', 'TST-12', 'TST-23', 'OTH-12']
  const waits: Record<string, string[]> = { 'TST-17': ['TST-21'], 'TST-12': ['TST-28'], 'TST-23': ['TST-35'] }
  const rows: LinkedRow[] = linkedRows.filter(({ id }) => inDrawing.includes(id)).map((row) => ({ ...row, blocked_by: waits[row.id] ?? row.blocked_by }))
  rows.push(
    issue('TST-16', 'todo', 3, 'Show who read a decision', ['TST-19']), issue('TST-25', 'backlog', 4, 'A sound when something is done', ['TST-17']),
    issue('TST-28', 'review', 3, 'Work without the internet, catch up later', ['TST-34'], has('agent-a')),
  )
  let number = 100
  const more = (blocked_by: string) => {
    const id = `TST-${String(number++)}`
    rows.push(issue(id, 'todo', 3, `${linkedRows[number % linkedRows.length]?.title ?? 'An issue'}, number ${String(number)}`, [blocked_by]))
    return id
  }
  // The other six steps of the chain.
  let last = 'TST-36'
  for (let i = 0; i < 6; i++) last = more(last)
  // Bushes that hang two steps and more away from the chain, none of them longer than it.
  const hangs = { 'TST-16': 31, 'TST-25': 8, 'TST-12': 46, 'TST-23': 9 }
  for (const [on, count] of Object.entries(hangs)) {
    const first = more(on)
    for (let i = 1; i < count; i++) more(first)
  }
  const bush = more('TST-23')
  while (rows.length < 512) more(bush)
  for (let i = 0; i < 96; i++) rows.push(issue(`TST-${String(number++)}`, 'todo', 3, `Alone, number ${String(number)}`))
  return rows
}

/** Two circles, as they can come over from another tracker, and a chain beside them. */
export function inCircle(): LinkedRow[] {
  const waits: Record<string, string[]> = { 'TST-14': ['TST-25'], 'TST-12': ['TST-23'] }
  return linkedRows.map((row) => ({ ...row, blocked_by: [...row.blocked_by, ...(waits[row.id] ?? [])] }))
}
