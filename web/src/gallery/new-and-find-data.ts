// Made-up issues for the gallery part of New issue, the command menu and search.
import { emptyDraft, type IssueDraft } from '../screens/new/draft.ts'
import type { SearchHit } from '../screens/find/hits.ts'
import type { Basics } from '../wire/Basics.ts'
import type { IssueRow } from '../wire/IssueRow.ts'

export const opened = Date.now()
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE

const statuses = (first: number) =>
  (
    [
      ['Backlog', 'backlog'], ['To do', 'todo'], ['In progress', 'progress'], ['In review', 'review'],
      ['Needs a check', 'needs_check'], ['Done', 'done'],
    ] as const
  ).map(([name, kind], i) => ({ id: first + i, name, kind, hidden: false }))

const project = (id: number, team: string, name: string, color: string) => ({
  id, team, name, goal: '', color, state: 'started', priority: 0, labels: [], lead: null, starts_on: null, due_on: null,
  health: null, agreement: '', orchestrator: null, shown_name: null,
})
const crew = (id: number, name: string, portrait: string) => ({ id, name, family: 'other', portrait, strengths: '', account: null, teams: [], teams_in_trash: [], on_shift: true })

export const basics: Pick<Basics, 'teams' | 'projects' | 'labels' | 'crew'> = {
  teams: [
    { id: 1, prefix: 'TST', name: 'Workshop', statuses: statuses(10), related_by_name: false, proof_rules: {}, who_checks: [{ project: null, type: null, issues: 'other_kind', pulls: null }], repos: [] },
    { id: 2, prefix: 'WEB', name: 'Website', statuses: statuses(20), related_by_name: false, proof_rules: {}, who_checks: [{ project: null, type: null, issues: 'other_kind', pulls: null }], repos: [] },
  ],
  projects: [
    project(1, 'TST', 'Claims and status', 'prog'), project(2, 'TST', 'Look and feel', 'check'), project(3, 'WEB', 'First page', 'rev'),
  ],
  labels: [
    { id: 1, team: null, group: null, pick_one: false, name: 'By keyboard', color: 'acc' },
    { id: 2, team: 'TST', group: null, pick_one: false, name: 'Board', color: 'rev' },
    { id: 3, team: 'TST', group: 'Size', pick_one: true, name: 'Small', color: 'done' },
    { id: 4, team: 'TST', group: 'Size', pick_one: true, name: 'Big', color: 'stuck' },
  ],
  crew: [{ ...crew(1, 'agent-a', 'spindle-blue'), teams_in_trash: ['OLD'] }, crew(2, 'agent-b', 'spool-green')],
}

const row = (id: number, title: string, status_kind: string, more: Partial<IssueRow> = {}): IssueRow => ({
  id: `TST-${String(id)}`, team: 'TST', title, status: 11, status_kind, priority: 3, type: null, area: null, project: 1, parent: null,
  labels: [], owners: [], claim: null, flags: [], done_means: [0, 0], children: [0, 0], files: 0, comments: 0, pulls: [], pulls_in_all: 0, starts_on: null, began_at: null, blocked_by: [], due_on: null,
  order: id, outside: false, created_at: opened - DAY, status_since: opened - DAY, updated_at: opened - 60 * MINUTE, created_by: 'owner', finished_at: null, ...more,
})
const claim = (name: string) => ({ crew: name, kind: 'work', since: opened - 60 * MINUTE, last_heard: opened - MINUTE, running_quiet: false, ends_at: opened + 29 * MINUTE })

export const rows: readonly IssueRow[] = [
  row(12, 'Drag a card to another column', 'review', { claim: claim('agent-a') }),
  row(14, 'Two agents can’t claim the same issue', 'progress', { claim: claim('agent-a') }),
  row(21, 'Bring issues over from another tracker', 'progress', { claim: claim('agent-b'), flags: ['stuck'] }),
  row(34, 'Match the tracker’s labels and people to ours', 'progress', { claim: claim('agent-a'), flags: ['running_quiet'] }),
  row(35, 'Compare both sides and list anything missing', 'todo', { outside: true }),
  row(32, 'Save a full copy of the old tracker first', 'done', { finished_at: opened - 60 * MINUTE }),
]

export interface KeptDraft {
  draft: IssueDraft
  savedAt: number
  lost?: { issue: string; keptBy: string }
  /** The server didn't file it, and said this. */
  refused?: string
}

const last = { team: 'TST', project: 1 }
export const made: readonly KeptDraft[] = [
  {
    draft: {
      ...emptyDraft('one', last),
      title: 'Drag a card between columns with the keyboard',
      description: 'Dragging needs a mouse. Let me pick a card up with the space bar and move it with the arrow keys.',
      doneMeans: [{ id: 'a', text: 'A card moves with the keys alone' }, { id: 'b', text: 'VoiceOver says where the card is now' }],
      priority: 3,
    },
    savedAt: opened,
  },
  { draft: { ...emptyDraft('two', last), project: 2, title: 'Show the night shift on the calendar', labels: [3, 4] }, savedAt: opened - DAY },
  { draft: { ...emptyDraft('three', last), description: 'The board could remember which columns are closed.' }, savedAt: opened - 4 * DAY },
  {
    draft: { ...emptyDraft('four', last), description: 'Also tell the second one what else is free.' },
    savedAt: opened - 4 * MINUTE,
    lost: { issue: 'TST-14', keptBy: 'agent-a' },
  },
]

const hit = (kind: string, id: string, title: string, snippet: string, by: string, ago: number, more: Partial<SearchHit> = {}): SearchHit => ({
  kind, id, title, snippet, by, by_person: false, authors: [by], at: opened - ago * MINUTE, outside: false, reported: false,
  place: 'title', project: null, comment: null, file: null, versions: null,
  row: kind === 'issue' ? rows.find((one) => one.id === id) : undefined, ...more,
})
export const hits: readonly SearchHit[] = [
  hit('issue', 'TST-21', 'Bring issues over from another tracker', '…ask for the next page with the marker from the last reply…', 'owner', 40, { where: 'Description' }),
  hit('issue', 'TST-35', 'Compare both sides and list anything missing', 'every marker is followed to the last page', 'agent-b', 50, { where: 'Done means' }),
  hit('issue', 'TST-32', 'Save a full copy of the old tracker first', '…kept the marker of each page, so that it can go on…', 'agent-a', 90, { where: 'How it was resolved' }),
  hit('comment', 'TST-21', 'Bring issues over from another tracker', 'I was counting rows. Trying the marker now.', 'agent-b', 20),
  hit('comment', 'TST-21', 'Bring issues over from another tracker', 'Are you asking for the next page with the marker from the last reply?', 'agent-a', 21),
  hit('comment', 'TST-35', 'Compare both sides and list anything missing', 'Does the marker ever run out?', 'someone', 30, { outside: true }),
  hit('file', 'TST-21', 'Bring issues over from another tracker', 'marker-test.csv', 'agent-b', 27, { place: 'file', file: 9, versions: 2 }),
  hit('learned', '4', 'The other tracker sends issues one page at a time. Use the marker, not a row count.', 'Use the marker, not a row count.', 'agent-a', 17),
]
