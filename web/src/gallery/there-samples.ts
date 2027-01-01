import type { AgentNow, NearlyUsed, PauseView, StoppedView, TalkView, UndoAll } from '../screens/rooms/made-of.ts'
import type { CrewMember } from '../wire/CrewMember.ts'
import type { HistoryLine } from '../wire/HistoryLine.ts'
import type { IssueRow } from '../wire/IssueRow.ts'
import { crew, now } from './rooms-samples.ts'

// The crew at work as the drawings have it, for the gallery. With the page's clock at 2:55 PM the
// times are those of the drawings.

const MIN = 60_000
const DAY = 24 * 60 * MIN
const ago = (minutes: number) => now - minutes * MIN

export const there: Record<keyof typeof crew, AgentNow> = {
  ...crew,
  e: { ...crew.e, finished_at: null, checks: 'TST-28' },
}

const row = (id: string, done_means: [number, number]): IssueRow => ({
  id, team: 'TST', title: 'Something', status: 1, status_kind: 'progress', priority: 0, type: null, area: null, project: null, parent: null, labels: [], owners: [], claim: null, flags: [],
  done_means, children: [0, 0], files: 0, comments: 0, starts_on: null, began_at: null, blocked_by: [], due_on: null, order: 1, outside: false, created_by: 'owner', created_at: ago(9000), status_since: ago(9000), updated_at: ago(3), finished_at: null, pulls: [], pulls_in_all: 0,
})
const member = (one: AgentNow, account: string, heard: number, has: IssueRow[] = []): CrewMember => ({
  crew: {
    id: one.id, name: one.name, family: one.family, portrait: one.portrait, strengths: '', account, teams: [], teams_in_trash: [],
    on_shift: typeof one.shift === 'object' && ('working' in one.shift || 'quiet' in one.shift),
  },
  working: has.length > 0,
  last_heard: Math.round(now - heard * MIN),
  work: { has, checks: [], owns: [], lately: [], pulls: [], pulls_in_all: 0, waiting_on_you: one.waiting_on_you ? 1 : 0, held_by: [] },
})
export const members: readonly CrewMember[] = [
  member(there.i, 'Claude, account 2', 1), member(there.a, 'Claude, account 1', 0.3, [row('TST-14', [2, 3])]), member(there.b, 'Claude, account 2', 1, [row('TST-12', [0, 2])]),
  member(there.e, 'OpenAI, work', 1), member(there.c, 'Codex', 2, [row('TST-21', [0, 3])]), member(there.d, 'Claude, account 1', 8, [row('TST-15', [1, 4])]),
  member(there.f, 'GLM', 45, [row('TST-33', [1, 2])]), member(there.g, 'Gemini, in Antigravity', 90, [row('TST-34', [0, 2])]), member(there.h, 'Claude, account 2', 140),
]

const january9 = () => {
  const at = new Date(now)
  return new Date(at.getFullYear(), at.getMonth(), at.getDate() + 11, 8).getTime()
}
export const nearly: NearlyUsed = {
  account: 'Codex', allowance: 'This week', used: 91, runs_out: ago(-125), full_again: january9(),
  has: { crew: 3, issue: 'TST-21', title: 'Bring issues over from another tracker' }, could: { crew: 8, allowance: '5 hours', used: 33 },
}

const evening = () => new Date(now).setHours(18, 0, 0, 0)
export const pauses: readonly PauseView[] = [
  { id: 1, what: { project: 1 }, name: 'Claims and status', by: 'owner', at: now, until: evening() },
  { id: 2, what: { crew: 8 }, name: 'agent-h', by: 'owner', at: now - DAY, until: null },
]

export const talk: TalkView = {
  talk: 'little', everybody: false,
  numbers: { an_hour: 6, rounds: 3, names: 3, letters: 2000, nearly: 90, remind_after: 10, out_after: 6 },
  heard: [[1, 4, 4], [2, 1, 1], [3, 6, 5], [5, 3, 3], [4, 2, 1], [6, 5, 5], [8, 0, 0]].map(([one = 0, told = 0, read = 0]) => ({ crew: one, told, read })),
}

let event = 500
const did = (issue: string, what: string, before: string | null, after: string | null, minutes: number): HistoryLine => ({
  event: ++event, step: null, at: ago(minutes), by: 'agent-a', issue, what, before, after, together: 0, can_undo: true, undone: false, undone_by: null, why_not: null, outside: false, imported: false, by_person: false,
})
const day = (number: number) => {
  const at = new Date(now)
  return `${String(at.getFullYear())}-12-${String(number)}`
}
const went = 'Others went on from there.'
export const allBack: UndoAll = {
  back: [
    did('TST-14', 'issue.description', null, 'If two do that at the same moment, both think they won.', 14), did('TST-14', 'issue.label', null, 'Database', 19),
    did('TST-35', 'issue.due_on', day(28), day(23), 33), did('TST-17', 'issue.priority', 'High', 'Medium', 36), did('TST-39', 'issue.create', null, 'Try 200 claims on a slow disk', 47),
  ],
  moved_on: [{ event: 490, issue: 'TST-14', set: 'High', changed: { what: 'TST-14', field: 'priority', called: 'priority', now: 'Medium', back: 'Urgent', by: 'owner', at: ago(5), also: null } }],
  cant: [[did('TST-14', 'claim.start', null, null, 12), went], [did('TST-14', 'proof.add', null, 'One', 9), went], [did('TST-14', 'proof.add', null, 'Two', 6), went], [did('TST-28', 'ask.answer', null, null, 4), went]],
  left: 0,
}

export const stopped: StoppedView = {
  at: ago(1),
  agents: [
    { crew: 9, how: 'ended', was: null, where: null, heard_at: null }, { crew: 3, how: 'ended', was: 'TST-21', where: null, heard_at: null }, { crew: 5, how: 'ended', was: 'TST-28', where: null, heard_at: null },
    { crew: 1, how: 'asked', was: 'TST-14', where: 'the Claude app', heard_at: now }, { crew: 4, how: 'asked', was: 'TST-15', where: 'the Claude app', heard_at: null }, { crew: 2, how: 'asked', was: 'TST-12', where: 'the Claude app', heard_at: null },
    { crew: 6, how: 'idle', was: null, where: null, heard_at: null }, { crew: 7, how: 'idle', was: null, where: null, heard_at: null }, { crew: 8, how: 'idle', was: null, where: null, heard_at: null },
  ],
}
