import { later } from '../parts/days.ts'
import type { PlannedRow } from '../screens/calendar/moves.ts'
import type { Known } from '../screens/issues/view.ts'
import type { ProjectView } from '../wire/ProjectView.ts'
import { known as usuallyKnown } from './made-up.ts'

// Issues and projects with days, for the gallery: those of the drawings `PlanCalendar` and
// `PlanTimeline`. Their today is always the same, so that a picture and a test see the same
// month on any day.

/** The day of the drawings: a Saturday. */
export const today = '2026-12-26'

/** Noon there, in the time zone of whoever looks. */
const at = (day: string) => new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)), 12).getTime()
const statusOf = (kind: string) => usuallyKnown.teams[0]?.statuses.find((one) => one.kind === kind)?.id ?? 3

function project(id: number, name: string, color: string | null, starts_on: string | null, due_on: string | null, state = 'started'): ProjectView {
  const [like] = usuallyKnown.projects
  if (!like) throw new Error('The gallery has no project.')
  return { ...like, id, name, color, starts_on, due_on, state }
}

export const projects: ProjectView[] = [
  project(1, 'Claims and status', 'prog', '2026-12-14', '2027-01-03'),
  project(2, 'Phone app', 'rev', '2027-01-04', '2027-02-08'),
  project(3, 'Look and feel', 'check', '2026-12-28', '2027-01-25'),
  project(4, 'Links to GitHub', 'done', '2026-12-03', '2026-12-21', 'completed'),
  project(5, 'Rooms', 'acc', '2027-01-20', '2027-02-09', 'planned'),
]
export const known: Known = { ...usuallyKnown, projects }

function issue(number: number, kind: string, title: string, due_on: string | null, more: Partial<PlannedRow> = {}): PlannedRow {
  return {
    id: `TST-${String(number)}`, team: 'TST', title, status: statusOf(kind), status_kind: kind, priority: 3, type: null, area: null,
    project: 1, parent: null, labels: [], owners: [], claim: null, flags: [], done_means: [0, 0], children: [0, 0], files: 0,
    pulls: [], pulls_in_all: 0, comments: 0, due_on, order: number, created_by: 'owner', outside: false, created_at: at('2026-12-01') + number, status_since: at('2026-12-01') + number, updated_at: at('2026-12-26'),
    finished_at: kind === 'done' ? at(due_on ?? '2026-12-20') : null, starts_on: null, began_at: null, blocked_by: [], ...more,
  }
}
const has = (crew: string) => ({ claim: { crew, kind: 'work', since: at('2026-12-26'), last_heard: at('2026-12-26'), running_quiet: false, ends_at: at('2026-12-26') + 30 * 60_000 } })

export const planned: PlannedRow[] = [
  issue(22, 'done', 'Draw a mark for each priority', '2026-12-01'),
  issue(24, 'done', 'Keep a draft when the window closes', '2026-12-03'),
  issue(32, 'done', 'Save a full copy of the old tracker first', '2026-12-07'),
  issue(30, 'done', 'Keep a claim while files change', '2026-12-10'),
  issue(29, 'done', 'End a claim with a handoff', '2026-12-14'),
  issue(20, 'needs_check', 'Say why a claim ended', '2026-12-31', { order: 90 }),
  issue(3, 'needs_check', 'Copy the database off the Mac every night', '2026-12-29', { order: 91 }),
  issue(21, 'progress', 'Bring issues over from another tracker', '2026-12-24', { flags: ['stuck'], starts_on: '2026-12-16', ...has('agent-c') }),
  issue(23, 'todo', 'Show pull request checks on the card', '2026-12-24', { project: 3 }),
  issue(14, 'progress', 'Two agents can’t claim the same issue', '2026-12-28', { began_at: at('2026-12-21'), ...has('agent-a') }),
  issue(15, 'progress', 'Waiting on you inbox', '2026-12-28', { starts_on: '2026-12-23', ...has('agent-b') }),
  issue(12, 'review', 'Drag a card between columns', '2026-12-28', { project: 3, starts_on: '2026-12-22', ...has('agent-b') }),
  issue(28, 'review', 'Work without the internet, catch up later', '2026-12-29', { starts_on: '2026-12-24', ...has('agent-a') }),
  issue(6, 'needs_check', 'Undo anything an agent did', '2026-12-29', { project: 3 }),
  issue(34, 'progress', 'Match labels and people to ours', '2026-12-30', { began_at: at('2026-12-25'), ...has('agent-d') }),
  issue(9, 'review', 'Draw the pencil icon set', '2026-12-30', { project: 3 }),
  issue(33, 'progress', 'Bring over comments and files', '2026-12-30', { project: 3 }),
  issue(37, 'todo', 'Say what couldn’t be brought over', '2026-12-30', { project: 3 }),
  issue(35, 'todo', 'Compare both sides and list anything missing', '2026-12-31', { starts_on: '2026-12-29' }),
  issue(36, 'todo', 'Review the whole import', '2027-01-04'),
  issue(17, 'todo', 'Claims expire when an agent goes quiet', '2027-01-05', { starts_on: '2027-01-04', project: 2 }),
  issue(13, 'todo', 'Name an agent’s branch after its issue', '2027-01-07', { project: 2 }),
  issue(18, 'todo', 'Answer a question from the lock screen', '2027-01-14', { project: 2, starts_on: '2027-01-04' }),
  ...[
    'Look for duplicates before filing a new issue', 'Show who read a decision', 'A sound when something is done', 'Your look on the phone, too',
    'Quiet hours', 'Two more themes', 'Find an issue by its number', 'Show when an agent was last heard from', 'Say how long a claim has been',
  ].map((title, i) => issue(40 + i, i === 2 ? 'backlog' : 'todo', title, null)),
]

/** Five issues, and none has a day. */
export const undated: PlannedRow[] = planned.filter(({ due_on }) => due_on === null).slice(0, 5)

/** So many issues, their days spread over half a year around today. */
export function manyPlanned(count: number): PlannedRow[] {
  return Array.from({ length: count }, (_, i) => {
    const like = planned[i % planned.length]
    const kind = ['todo', 'progress', 'review', 'backlog', 'todo', 'done'][i % 6] ?? 'todo'
    const due = i % 5 === 4 ? null : later(today, { days: ((i * 37) % 180) - 60 })
    return issue(i + 1, kind, `${like?.title ?? 'An issue'}, number ${String(i + 1)}`, due, {
      project: (i % 5) + 1,
      ...(due !== null && i % 3 === 0 && { starts_on: later(due, { days: -(i % 11) }) }),
      ...(due !== null && i % 3 === 1 && kind !== 'todo' && { began_at: at(later(due, { days: -(i % 9) })) }),
    })
  })
}
