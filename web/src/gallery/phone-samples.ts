import { choices as usualChoices, samples } from './issue-samples.ts'
import { members, saidOf } from './crew-samples.ts'
import type { AskView } from '../wire/AskView.ts'
import type { IssueRow } from '../wire/IssueRow.ts'
import type { IssueView } from '../wire/IssueView.ts'
import type { Known } from '../screens/issues/view.ts'
import type { SearchHit } from '../screens/find/hits.ts'
import type { NewsLine } from '../phone/screens/inbox/lines.ts'
import type { PhonePrefs } from '../phone/screens/settings/settings.tsx'
import type { Waits } from '../phone/around.ts'

// Made-up things for the phone's pages. Nobody and nothing in here is real.

export const MIN = 60_000
export const HOUR = 60 * MIN
/** All times go by the moment in which the page was opened. */
export const NOW = Date.now()

export { members, saidOf }
/** With a label that has the name of one in a group. */
export const choices = { ...usualChoices, labels: [...usualChoices.labels, { id: 9, team: null, group: null, pick_one: false, name: 'Small', color: 'rev' }] }
/** agent-g leads one of them, and has no issue of its own. */
export const projects = choices.projects.map((one) => (one.id === 1 ? { ...one, lead: 'agent-g' } : one))
export const faces = members.map(({ crew }) => crew)

const ask = (id: number, issue: string | null, crew: string | null, question: string, more: Partial<AskView> = {}): AskView => ({
  id, issue, crew, question, choices: [], pick: null, reason: null, meanwhile: null, asked_at: NOW - 8 * MIN,
  answer: null, answered_at: null, reported_by: null, reopened_at: null, closed_itself: false, ...more,
})

export const asks: AskView[] = [
  ask(15, 'TST-15', 'agent-d', 'Should answered questions stay in the inbox for a day?', {
    choices: ['Remove them right away', 'Keep them for a day'], pick: 'Keep them for a day', meanwhile: 'I go on with the order of the list.',
    reason: 'Keeping them makes it easy to change your mind. Removing them right away keeps the list short. I’d keep them, greyed out at the bottom.',
  }),
  ask(21, 'TST-21', 'agent-b', 'The import failed three times. Keep trying, or hand it over?', {
    asked_at: NOW - 25 * MIN, choices: ['Hand it over', 'Keep trying'], pick: 'Hand it over', meanwhile: 'I wait. I have nothing else to do.',
    reason: 'It stops after the first page every time. I tried smaller batches and a slower pace. Somebody who knows the old tracker should look at it.',
  }),
  ask(9, 'TST-9', 'agent-h', 'Which pencil line do you like: thin or medium?', { asked_at: NOW - HOUR }),
]
export const passedOn = ask(6, 'TST-6', 'agent-a', 'OK to remove 3 finished worktrees?', {
  asked_at: NOW - 40 * MIN, reason: 'All of it is merged, and they take 4 GB.', choices: ['Yes, remove them', 'No, keep them'], pick: 'Yes, remove them',
  answer: 'Yes, remove them.', answered_at: NOW - 20 * MIN, reported_by: 'agent-a',
})
export const unsaid: AskView = { ...passedOn, id: 7, answer: 'Answered in chat' }
export const notice = ask(3, null, null, 'The last backup didn’t work. The disk is full. Make room on it, and Nonlinear tries again by itself in an hour.')

const sample = (name: string) => {
  const one = samples[name]
  if (!one) throw new Error(`There is no made-up issue called ${name}.`)
  return one
}
export const page = sample('page')
/** Its proof is a PDF. The owner showed its lines with one that somebody outside sent. */
export const withPdf: IssueView = {
  ...page.issue,
  comments: page.issue.comments.map((one) => (one.attachment ? { ...one, attachment: { ...one.attachment, name: 'claims.pdf' } } : one)),
  done_means: page.issue.done_means.map((one) => (one.attachment ? { ...one, by: 'owner', attachment: { ...one.attachment, name: 'claims.pdf', outside: true } } : one)),
}
export const check = sample('check')
export const outside = sample('outside')
/** Somebody outside wrote it, and what was said about the work came from there too. */
export const outsideCheck: IssueView = { ...check.issue, outside: true, comments: check.issue.comments.map((one) => ({ ...one, outside: true })) }
export const stuck = sample('stuck')

const base = members.flatMap(({ work }) => [...work.has, ...work.checks, ...work.owns, ...work.lately.map(({ row }) => row)])
const status: Record<string, number> = { backlog: 1, todo: 2, progress: 3, review: 4, needs_check: 5, done: 6, canceled: 7 }
/** Every issue once, with the number of its status. */
export const rows: IssueRow[] = [...new Map(base.map((row) => [row.id, {
  ...row, status: status[row.status_kind] ?? 2, priority: Number(row.id.slice(4)) % 5, project: Number(row.id.slice(4)) % 3 || null, outside: row.id === 'TST-9',
}])).values()]
export const known: Known = {
  teams: [{ id: 1, prefix: 'TST', name: 'Test', statuses: [...choices.statuses], related_by_name: false, proof_rules: {}, who_checks: [{ project: null, type: null, issues: 'other_kind', pulls: null }], repos: [] }],
  projects: [...choices.projects], labels: [...choices.labels], crew: [...faces],
}

/** A second team, which gives two names another meaning: its "In review" is a kind of progress, and
    its "Stuck" is a status like any other. So two groups of the list can have the same name. */
const webStatuses = [
  { id: 11, name: 'Stuck', kind: 'todo', hidden: false },
  { id: 12, name: 'In progress', kind: 'progress', hidden: false },
  { id: 13, name: 'In review', kind: 'progress', hidden: false },
] as const
export const twoTeams: { known: Known; rows: IssueRow[] } = {
  known: { ...known, teams: [...known.teams, ...known.teams.map((one) => ({ ...one, id: 2, prefix: 'WEB', name: 'Web', statuses: [...webStatuses] }))] },
  rows: [...rows, ...rows.filter(({ id }) => id === 'TST-14').flatMap((row) => ([[1, 13, 'progress'], [2, 13, 'progress'], [3, 11, 'todo']] as const).map(([number, status, kind]) => ({
    ...row, id: `WEB-${String(number)}`, title: `Page ${String(number)}`, project: null, claim: null, flags: [], status, status_kind: kind,
  })))],
}

export const comment: Waits = { id: 'w1', is: 'comment', issue: 'TST-14', says: 'Try it with 500, too.', at: NOW - 3 * MIN }
export const answered: Waits = { id: 'w2', is: 'answer', thing: 'ask-15', issue: 'TST-15', to: 'agent-d', says: 'Keep them for a day', at: NOW - 6 * MIN }
export const made: Waits = { id: 'w3', is: 'new', issue: null, says: 'Show the time of the last backup in the menu bar', at: NOW - 2 * MIN }

const news = (id: number, at: number, kind: NewsLine['kind'], issue: string, by: string | null, more: Partial<NewsLine> = {}): NewsLine => ({
  id, at: NOW - at, kind, issue, by, text: null, pull: null, checked: false, count: 1, read_at: null, ...more,
})
export const away = {
  since: NOW - 4 * HOUR,
  look: [
    news(31, 25 * MIN, 'stuck', 'TST-21', 'agent-b'),
    news(30, 70 * MIN, 'sent_back', 'TST-28', 'agent-c'),
    news(29, 100 * MIN, 'needs_somebody', 'TST-9', null),
  ],
  well: [
    news(28, 50 * MIN, 'finished', 'TST-29', 'agent-a'), news(27, 90 * MIN, 'finished', 'TST-24', 'agent-c', { checked: true }),
    news(26, 95 * MIN, 'pull_merged', 'TST-29', null, { pull: 26 }), news(25, 200 * MIN, 'finished', 'TST-22', 'agent-h'),
  ],
}
export const matters = [
  news(20, 5 * HOUR, 'answered_you', 'TST-28', 'agent-c'),
  news(19, 26 * HOUR, 'pull_merged', 'TST-6', null, { pull: 27, read_at: NOW - 24 * HOUR }),
]
export const rest = [news(18, 6 * HOUR, 'finished', 'TST-8', 'agent-b'), news(17, 27 * HOUR, 'sent_back', 'TST-20', 'agent-f', { read_at: NOW - 24 * HOUR })]

const hit = (kind: string, id: string, by: string, snippet: string, at: number): SearchHit => {
  const row = rows.find((one) => one.id === id)
  return {
    kind, id, by, by_person: false, snippet, at: NOW - at, title: row?.title ?? '', outside: false, authors: [by], reported: false, row,
    place: kind === 'comment' ? 'comment' : snippet === '' ? 'title' : 'description',
    project: null, comment: kind === 'comment' ? 1 : null, file: null, versions: null,
  }
}
/** All that the made-up phone finds anything in. */
export const hits: SearchHit[] = [
  hit('issue', 'TST-6', 'owner', '', 22 * HOUR),
  hit('issue', 'TST-28', 'owner', '…and an undo brings it back.', 30 * HOUR),
  hit('comment', 'TST-6', 'agent-a', '40 changes, each undo tried.', 25 * HOUR),
]

export const prefs: PhonePrefs = {
  tell: { triage: false, woke: false, reaction: false, asked: true, stuck: true, needs_your_check: true, new_folder: true, from_nonlinear: true, finished: false, pull_merged: false, sent_back: false, needs_somebody: false, reported: false, named_you: false, went_in_circles: false },
  isQuiet: true, night: ['10:00 PM', '7:00 AM'], look: null, clearsAfter: 30, answerWaits: 5,
}
