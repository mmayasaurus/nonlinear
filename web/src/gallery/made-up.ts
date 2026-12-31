import { dayAt, later } from '../parts/days.ts'
import type { Known } from '../screens/issues/view.ts'
import type { Flag } from '../wire/Flag.ts'
import type { IssueRow } from '../wire/IssueRow.ts'

// Issues that nobody has, for the gallery: those of the drawings `FlagsList` and `FlagsBoard`.

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const now = Date.now()
export const today = dayAt(now)

const statuses = [
  ['Triage', 'triage'], ['Backlog', 'backlog'], ['To do', 'todo'], ['In progress', 'progress'], ['In review', 'review'],
  ['Needs a check', 'needs_check'], ['Done', 'done'], ['Canceled', 'canceled'], ['Duplicate', 'duplicate'],
] as const
type Kind = (typeof statuses)[number][1]
const numberOf = (kind: Kind) => statuses.findIndex(([, one]) => one === kind) + 1

const crew = [
  ['agent-a', 'skein-green'], ['agent-b', 'spindle-blue'], ['agent-c', 'skein-orange'], ['agent-d', 'spool-green'],
] as const

export const known: Known = {
  teams: [
    {
      id: 1, prefix: 'TST', name: 'Test team', related_by_name: false, proof_rules: { '*': 'agent' }, who_checks: [{ project: null, type: null, issues: 'other_kind', pulls: null }], repos: [],
      statuses: statuses.map(([name, kind], i) => ({ id: i + 1, name, kind, hidden: kind === 'triage' })),
    },
  ],
  projects: [
    ['Claims and status', 'prog'], ['Phone app', 'rev'], ['Look and feel', 'check'],
  ].map(([name = '', color = null], i) => ({
    id: i + 1, team: 'TST', name, goal: '', color, state: 'started', priority: 0, labels: [], lead: null, starts_on: null,
    due_on: null, health: null, agreement: '', orchestrator: null, shown_name: null,
  })),
  labels: ([
    ['Bug', 'stuck', 'Kind'], ['Idea', 'rev', 'Kind'], ['Screens', 'check', null], ['Database', 'done', null],
  ] as const).map(([name, color, group], i) => ({ id: i + 1, team: null, group, pick_one: group !== null, name, color })),
  crew: crew.map(([name, portrait], i) => ({
    id: i + 1, name, family: 'model', portrait, strengths: '', account: null, teams: [], teams_in_trash: [], on_shift: true,
  })),
}

function issue(number: number, kind: Kind, priority: number, title: string, more: Partial<IssueRow> = {}): IssueRow {
  return {
    id: `TST-${String(number)}`, team: 'TST', title, status: numberOf(kind), status_kind: kind, priority, type: null, area: null,
    project: 1, parent: null, labels: [], owners: [], claim: null, flags: [], done_means: [0, 0], children: [0, 0], files: 0,
    pulls: [], pulls_in_all: 0, comments: 0, starts_on: null, began_at: null, blocked_by: [], due_on: null, order: number, outside: false, created_by: 'owner', created_at: now - number * HOUR, updated_at: now - 10 * MINUTE,
    status_since: now - number * HOUR, finished_at: kind === 'done' ? now - 20 * HOUR : null, ...more,
  }
}
const has = (who: string, minutes: number, more: { kind?: string; quiet?: number } = {}) => ({
  crew: who, kind: more.kind ?? 'work', since: now - minutes * MINUTE, last_heard: now - (more.quiet ?? 1) * MINUTE,
  ends_at: now + 10 * MINUTE, running_quiet: more.quiet !== undefined,
})
const blocked = (...by: string[]): Flag => ({ blocked: { by } })
const yesterday = now - 24 * HOUR

export const madeUp: IssueRow[] = [
  issue(21, 'progress', 2, 'Bring issues over from another tracker', {
    order: 4, claim: has('agent-c', 65), flags: ['stuck', 'waiting_on_you', 'flagged'], due_on: later(today, { days: -2 }),
    done_means: [0, 3], labels: [1, 4], files: 2,
  }),
  issue(14, 'progress', 1, 'Two agents can’t claim the same issue', {
    order: 1, claim: has('agent-a', 12), done_means: [2, 3], labels: [1, 4], comments: 3, type: 'bug', area: 'core', owners: ['owner', 'agent-a'],
  }),
  issue(15, 'progress', 2, 'Waiting on you inbox', { order: 2, claim: has('agent-b', 8), flags: ['waiting_on_you'], labels: [3] }),
  issue(34, 'progress', 3, 'Match labels and people to ours', {
    order: 3, claim: has('agent-d', 190, { quiet: 125 }), flags: ['running_quiet', { same_files: { with: ['TST-28'] } }], area: 'core',
  }),
  issue(9, 'review', 4, 'Draw the pencil icon set', { updated_at: yesterday, flags: ['waiting_on_you', 'needs_owner'], type: 'docs' }),
  issue(12, 'review', 3, 'Drag a card between columns', { claim: has('agent-b', 40), comments: 1, area: 'web' }),
  issue(28, 'review', 3, 'Work without the internet, catch up later', {
    claim: has('agent-a', 6), flags: [{ same_files: { with: ['TST-34'] } }],
  }),
  issue(6, 'needs_check', 2, 'Undo anything an agent did', { updated_at: yesterday, order: 1, flags: ['needs_your_check'] }),
  issue(3, 'needs_check', 1, 'Copy the database off the Mac every night', { order: 2, claim: has('agent-d', 18, { kind: 'check' }) }),
  issue(17, 'todo', 2, 'Claims expire when an agent goes quiet', { order: 1, flags: ['flagged'], owners: ['agent-b'] }),
  issue(23, 'todo', 3, 'Show pull request checks on the card', { order: 2, due_on: later(today, { days: -2 }), labels: [2, 3] }),
  issue(19, 'todo', 3, 'Look for duplicates before filing a new issue', { order: 3, flags: [blocked('TST-21')], outside: true }),
  issue(35, 'todo', 2, 'Compare both sides and list anything missing', { order: 4, flags: [blocked('TST-21', 'TST-34', 'TST-14')] }),
  issue(36, 'todo', 3, 'Review the whole import', { order: 5, flags: [blocked('TST-35')], due_on: later(today, { days: 5 }), parent: 'TST-21' }),
  ...[
    'Draw a mark for each priority', 'Keep a draft when the window closes', 'End a claim with a handoff', 'Keep a claim while files change',
    'Save a full copy first', 'Say why a claim ended', 'Show when an agent was last heard from', 'Find an issue by its number',
  ].map((title, i) => issue(40 + i, 'done', 2 + (i % 3), title)),
]

/** So many issues, in all statuses, with everything that the few above have. */
export function many(count: number): IssueRow[] {
  const kinds: Kind[] = ['todo', 'todo', 'progress', 'review', 'needs_check', 'backlog', 'done']
  return Array.from({ length: count }, (_, i) => {
    const kind = kinds[i % kinds.length] ?? 'todo'
    const like = madeUp[i % 14]
    return issue(i + 1, kind, i % 5, `${like?.title ?? 'An issue'}, number ${String(i + 1)}`, {
      project: (i % 3) + 1,
      ...(kind !== 'done' && like && { claim: like.claim, flags: like.flags, labels: like.labels, due_on: like.due_on }),
    })
  })
}
