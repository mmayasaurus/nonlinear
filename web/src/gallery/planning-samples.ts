import { dayAt, later } from '../parts/days.ts'
import type { Came, Cycle, Facts, Flow, HealthSaid, Initiative, Milestone, Pace, PlannedProject, ProjectUpdate, Repeating, UpdateDraft } from '../screens/planning/made-of.ts'
import { madeUp } from './made-up.ts'
import type { CrewView } from '../wire/CrewView.ts'
import type { IssueRow } from '../wire/IssueRow.ts'
import type { ProjectView } from '../wire/ProjectView.ts'

// Made-up planning, for the gallery only. The numbers are those of the drawings, and their days
// too on December 16, 2026: every day here is counted from today.

const now = Date.now()
const today = dayAt(now)
export const dayFrom = (days: number) => later(today, { days })
/** At noon, so many days from today. */
const at = (days: number) => {
  const noon = new Date(now)
  noon.setDate(noon.getDate() + days)
  return noon.setHours(12, 0, 0, 0)
}

const sum = (issues: number) => ({ issues, points: issues * 2, without: 0 })
/** In all, begun, done. */
const point = (days: number, [all, begun, done]: readonly [number, number | null, number]) => ({
  day: dayFrom(days), all: sum(all), begun: begun === null ? null : sum(begun), done: sum(done),
})
const WEEKS = [[28, 0, 0], [31, 4, 1], [34, 5, 4], [36, 6, 8], [38, 7, 11], [40, 7, 15], [42, 7, 20], [42, 8, 23], [44, 6, 26]] as const
export const projectFlow: Flow = {
  points: [...WEEKS.map((one, i) => point(i === 0 ? -58 : i * 7 - 59, one)), point(0, [44, 6, 27])],
  begun_known_from: null,
  emptied: 0,
}
/** As it is for a project whose first weeks came from somewhere else. */
export const partlyKnown: Flow = {
  points: projectFlow.points.map((one, i) => (i < 3 ? { ...one, begun: null } : one)),
  begun_known_from: dayFrom(-38),
  emptied: 2,
}
export const projectPace: Pace = { weeks: 8, early: dayFrom(27), late: dayFrom(60) }

const step = (id: number, name: string, days: number, by: Milestone['due_by'], all: number, begun: number, done: number, finished: number | null = null): Milestone => ({
  id, project: 1, name, note: '', due_on: dayFrom(days), due_by: by, position: id, all, begun, done, finished_on: finished === null ? null : dayFrom(finished),
})
export const steps: Milestone[] = [
  step(1, 'One agent for each issue', -10, 'day', 14, 0, 14, -12),
  step(2, 'Everything out of the other tracker', 2, 'day', 16, 6, 9),
  step(3, 'Undo and checks that hold', 23, 'day', 9, 0, 3),
  step(4, 'The board without a mouse', 46, 'month', 5, 0, 1),
]

const project = (id: number, name: string, color: string, more: Partial<ProjectView> = {}): ProjectView => ({
  id, team: 'TST', name, goal: '', color, state: 'started', priority: 0, labels: [], lead: null, starts_on: null, due_on: null,
  health: null, agreement: '', orchestrator: null, shown_name: null, ...more,
})
const said = (health: HealthSaid['health']): HealthSaid => ({ health, by: 'owner', at: at(-2) })
const planned = (its: ProjectView, all: number, begun: number, done: number, more: Partial<PlannedProject> = {}): PlannedProject => ({
  project: its, due_by: 'day', steps: [], all, begun, done, said: null, waits_for: [], ...more,
})
const someSteps = (names: readonly string[], finished: number): Milestone[] =>
  names.map((name, i) => step(10 + i, name, 20, 'day', 4, 0, i < finished ? 4 : 1, i < finished ? -5 : null))

export const claims = planned(
  project(1, 'Claims and status', 'prog', { goal: 'Every issue has one agent at most, and you always see who has what.', lead: 'agent-e', starts_on: dayFrom(-58), due_on: dayFrom(44) }),
  44, 6, 27, { steps, said: said('at_risk') },
)
export const phone = planned(project(2, 'Phone app', 'rev', { due_on: dayFrom(105) }), 16, 1, 2, { due_by: 'month', waits_for: [1] })
export const looks = planned(project(3, 'Look and feel', 'check', { due_on: dayFrom(40) }), 22, 3, 14, {
  said: said('on_track'), steps: someSteps(['Every icon', 'Dark, as good as light', 'Large words'], 1),
})
export const code = planned(project(4, 'Pull requests', 'done', { state: 'completed', due_on: dayFrom(-5) }), 21, 0, 21, { steps: someSteps(['Read', 'Link', 'Check'], 3) })
export const more = planned(project(5, 'Two of us', 'stuck'), 9, 0, 0)

const issues = (...numbers: number[]) => numbers.map((n) => `TST-${String(n)}`)
/** So many, one after the other. */
const from = (count: number, first: number) => issues(...Array.from({ length: count }, (_, i) => first + i))
export { from as issues }
const HOUR = 3_600_000
const facts: Facts = {
  from: at(-9), to: at(-3), done: issues(30, 31, 32), added: issues(41, 42), canceled: [], sent_back: issues(12), stuck: issues(21), waits_for_owner: [], worked: 22 * HOUR,
}
export const update: ProjectUpdate = {
  id: 1, health: 'at_risk', drafted_by: 'agent-e', published_by: 'owner', at: at(-2), facts,
  text: 'The import stops after the first page, so the second step will take until next week. Everything that is finished holds.',
}


/** The next update, as an agent has written it. A step is late meanwhile, and two issues were finished since. */
export const draft: UpdateDraft = {
  id: 2, health: 'on_track', drafted_by: 'agent-e', at: now - 2 * HOUR, done_since: issues(33, 34),
  text: 'The old issues are here, and both sides have the same number. agent-c got the import past the first page on Thursday.\n\nWhat is left are the pictures in old issues and one last review. Both are expected by Wednesday. After that the undo is next, and it can begin without waiting for anything.',
}
export const since: Facts = {
  from: at(-2), to: now, done: issues(21, 33, 34, 24, 25), added: issues(53), canceled: [], sent_back: issues(21, 12), stuck: issues(35), waits_for_owner: issues(15, 6), worked: 31 * HOUR,
}
export const out: ProjectUpdate[] = [update, { ...update, id: 0, health: 'on_track', at: at(-9) }, { ...update, id: -1, health: 'on_track', at: at(-16) }]
export const late: PlannedProject = {
  ...claims, steps: steps.map((one) => (one.id === 2 ? { ...one, due_on: dayFrom(-3), done: 12, begun: 4 } : one)),
}

/** Two whole weeks old, so nobody can say yet when it is finished. */
export const young: Flow = { points: [point(-16, [12, 0, 0]), point(-10, [14, 3, 1]), point(-3, [15, 4, 4]), point(0, [15, 5, 5])], begun_known_from: null, emptied: 0 }
const GROWS = [[10, 0, 0], [13, 2, 0], [17, 3, 1], [19, 3, 3], [22, 4, 4], [26, 4, 6], [28, 5, 8], [31, 5, 10], [34, 6, 12]] as const
export const growing: Flow = { points: [...GROWS.map((one, i) => point(i === 0 ? -58 : i * 7 - 59, one)), point(0, [34, 6, 12])], begun_known_from: null, emptied: 0 }

/** It is only planned, and would begin before the one that it waits for ends. */
export const waiting: PlannedProject = {
  ...phone,
  project: { ...phone.project, state: 'planned', starts_on: dayFrom(33) },
  steps: [step(21, 'Answer from anywhere', 51, 'day', 7, 0, 2), step(22, 'Your look on the phone, too', 74, 'month', 5, 0, 0), step(23, 'Quiet while you sleep', 105, 'month', 4, 0, 0)],
}

export const crew: CrewView[] = ([['agent-a', 'sheep-white'], ['agent-b', 'sheep-gray'], ['agent-c', 'skein-yellow'], ['agent-d', 'sheep-brown'], ['agent-e', 'spindle-blue']] as const).map(
  ([name, portrait], i) => ({ id: i + 1, name, family: 'model', portrait, strengths: '', account: null, teams: [], teams_in_trash: [], on_shift: true }),
)

const DAILY = [[17, 3, 1], [17, 4, 2], [17, 4, 4], [18, 4, 5], [18, 5, 6], [18, 5, 6], [18, 5, 6], [19, 6, 8], [20, 6, 10], [20, 5, 12]] as const
export const cycleFlow: Flow = { points: DAILY.map((one, i) => point(i - 9, one)), begun_known_from: null, emptied: 0 }
export const running: Cycle = { id: 7, team: 'TST', number: 7, name: 'The old issues are here', note: '', starts_on: dayFrom(-9), ends_on: dayFrom(4), state: 'running' }
export const after: Cycle = { id: 8, team: 'TST', number: 8, name: null, note: '', starts_on: dayFrom(5), ends_on: dayFrom(18), state: 'next' }
export const came: Came = { at_start: from(17, 60), later: issues(17, 35, 36), in_the_break: [] }
export const firstDay: Flow = { points: [point(0, [10, 0, 0])], begun_known_from: null, emptied: 0 }

const IN_IT = [21, 14, 15, 12, 6, 17, 35, 36]
const finishedRows = madeUp.filter(({ status_kind }) => status_kind === 'done')
/** Eight that are open, and twelve that are done. */
export const inCycle: IssueRow[] = [
  ...IN_IT.flatMap((n) => madeUp.find(({ id }) => id === `TST-${String(n)}`) ?? []),
  ...Array.from({ length: 12 }, (_, i) => finishedRows[i % finishedRows.length]).flatMap((one, i) => (one ? [{ ...one, id: `TST-${String(60 + i)}`, title: i < finishedRows.length ? one.title : `${one.title}, once more` }] : [])),
]

/** Made-up issues that only stand in a cycle: nobody has them, and nothing is wrong with them. */
const plain = (kind: IssueRow['status_kind'], first: number, titles: readonly string[]): IssueRow[] => {
  const like = madeUp.find(({ status_kind }) => status_kind === kind) ?? madeUp[0]
  const status = { backlog: 2, todo: 3, done: 7, canceled: 8 }[kind as 'todo']
  return titles.flatMap((title, i) => like ? [{ ...like, id: `TST-${String(first + i)}`, title, status, status_kind: kind, claim: null, flags: [], due_on: null, priority: ([2, 2, 3, 3, 3, 4] as const)[i % 6] ?? 3 }] : [])
}
export const plannedRows: IssueRow[] = [
  ...plain('todo', 40, [
    'Undo a whole day at once', 'Fetch pictures again that didn’t arrive', 'Say who is touched by an undo', 'Show an undo in the history', 'Drag a card between columns with the keyboard', 'Move between cards with the arrow keys',
    'Show pull request checks on the card', 'Answer a question from the lock screen', 'Look for duplicates before filing a new issue', 'A calendar that shows due dates and night shifts', 'Say when the last copy was made', 'Show who has an issue in the search',
  ]),
  ...plain('backlog', 52, ['Keep the place in a long list', 'Shorter names for long branches', 'Say how old a copy is', 'Two windows side by side']),
]
const WAS = [[16, 2, 0], [16, 4, 1], [17, 4, 3], [17, 5, 3], [17, 5, 4], [17, 5, 5], [17, 5, 5], [18, 5, 6], [18, 6, 7], [19, 6, 8], [19, 5, 10], [19, 5, 12], [19, 4, 13], [19, 4, 14]] as const
export const overFlow: Flow = { points: WAS.map((one, i) => point(i - 23, one)), begun_known_from: null, emptied: 0 }
export const over: Cycle = { id: 6, team: 'TST', number: 6, name: 'One agent for each issue', note: '', starts_on: dayFrom(-23), ends_on: dayFrom(-10), state: 'over' }
export const movedRows: IssueRow[] = [15, 12, 17, 36].flatMap((n) => madeUp.find(({ id }) => id === `TST-${String(n)}`) ?? [])
export const overRows: IssueRow[] = [
  ...plain('done', 70, [
    'Keep a draft when the window closes', 'End a claim with a handoff', 'Keep a claim while files change', 'Draw a mark for each priority', 'Say who has an issue on the board', 'One line for each change in the history', 'Keep the last 30 copies',
    'Type a day instead of picking it', 'Sort a column by age', 'Ask before a team goes', 'Say when somebody else has it', 'Notes stay with the issue', 'Show what an agent is at', 'Free an issue after a quiet while',
  ]),
  ...plain('canceled', 84, ['Two agents for one issue']),
]
const PAST = [[6, 14, 19], [5, 9, 17], [4, 12, 15], [3, 10, 12], [2, 7, 13], [1, 4, 8]] as const
export const past = PAST.map(([n, done, all]) => ({ cycle: { ...over, id: n, number: n, ...(n !== 6 && { name: null }) }, done, all }))

const goal = (id: number, name: string, about: string, due: [string, Initiative['due_by']], projects: number[], more: Partial<Initiative> = {}): Initiative => ({
  id, name, goal: about, color: 'acc', state: 'running', priority: 0, labels: [], due_on: due[0], due_by: due[1], parent: null, position: id, said: null, projects, ...more,
})
const year = Number(today.slice(0, 4)) + 1
export const initiatives: Initiative[] = [
  goal(1, 'The other tracker isn’t needed any more', 'All our work lives here, on our own Mac', [`${String(year)}-03-31`, 'quarter'], [], { said: said('at_risk') }),
  goal(2, 'Nothing is left behind', 'Every issue and every pull request has come along', [dayFrom(46), 'day'], [1, 4], { parent: 1, said: said('at_risk') }),
  goal(3, 'It works on the go', 'Answer an agent from anywhere', [dayFrom(105), 'month'], [2], { parent: 1 }),
  goal(4, 'Pleasant to look at all day', 'In light and in dark, for tired eyes too', [`${String(year)}-06-30`, 'half'], [3], { said: said('on_track') }),
  goal(5, 'More than one of us', 'Two people and their agents, side by side', [`${String(year)}-12-31`, 'year'], [5]),
]

const nobodyWaits = { on: true, open: null, is_template_in_trash: false, due_after_days: null, first_on: '2026-12-01' }
export const repeats: Repeating[] = [
  { ...nobodyWaits, id: 1, template: 1, name: 'Look through the open questions', repeat: { every: 'weekday', each: 1, at: '09:00' }, next_on: '2026-12-17', turns: ['agent-a', 'agent-b', 'agent-d'] },
  { ...nobodyWaits, id: 2, template: 2, name: 'Try a backup out', repeat: { every: { month_weekday: { nth: 1, weekday: 1 } }, each: 1, at: '00:00' }, next_on: '2027-01-04', turns: ['agent-e'], open: { id: 'TST-38', since: '2026-12-07' } },
  { ...nobodyWaits, id: 3, template: 9, name: 'Tidy up old worktrees', repeat: { every: { month_day: 31 }, each: 1, at: '00:00' }, next_on: null, turns: [], on: false, is_template_in_trash: true },
  { ...nobodyWaits, id: 4, template: 3, name: 'Bring the libraries up to date', repeat: { every: { week: [1] }, each: 2, at: '08:00' }, next_on: '2026-12-28', turns: ['agent-c', 'agent-a'], due_after_days: 5 },
]
export const templates = [{ id: 1, name: 'Look through the open questions' }, { id: 2, name: 'Try a backup out' }, { id: 3, name: 'Bring the libraries up to date' }, { id: 4, name: 'Read the notes of last month' }]
