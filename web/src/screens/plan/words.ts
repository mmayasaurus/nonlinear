import type { Color } from '../../theme/palettes.ts'
import { flagWords } from '../../parts/flag-words.ts'
import { statusName } from '../../icons/marks.tsx'
import { isLong, pastInWords, whoDid } from '../history/past.ts'
import type { IconName } from '../../icons/icons.ts'
import type { DidLine, FoundInNotes, GoalView, LiveIssue, OfferView, Orchestrator, RunningPiece, RunState } from './made-of.ts'

// What these pages say, wherever it is more than a fixed sentence.

/** What it is called: `start` begins a sentence. Without a name of the owner's it has none. */
export interface LeadName {
  name: string
  start: string
}
export function leadName({ shown_name: name }: Pick<Orchestrator, 'shown_name'>): LeadName {
  const own = name?.trim() ?? ''
  return own === '' ? { name: 'your orchestrator', start: 'Your orchestrator' } : { name: own, start: own }
}

/** How an issue is now. With `since` a time stands behind the words. */
export interface NowState {
  words: string
  since: number | null
  color: Color
}
/** `status`: what its team calls the status that it has. */
export function stateOf(row: LiveIssue, status = statusName(row.status_kind)): NowState {
  const { flags, claim, status_kind: kind } = row
  if (flags.includes('stuck')) return { words: 'Stuck', since: row.stuck_since ?? null, color: 'stuck' }
  if (claim?.running_quiet) return { words: 'Quiet for', since: claim.last_heard, color: 'prog' }
  if (claim) return { words: claim.kind === 'check' ? 'Checking' : 'Working', since: claim.since, color: 'mut' }
  const blocked = flags.find((flag) => typeof flag === 'object' && 'blocked' in flag)
  if (blocked) return { words: flagWords(blocked), since: null, color: 'mut' }
  return { words: status, since: null, color: kind === 'done' ? 'done' : 'mut' }
}

const over = ['done', 'canceled', 'duplicate']

/** "TST-21, agent-c" */
export function calledIn({ id, claim, status_kind: kind }: LiveIssue): string {
  if (claim) return `${id}, ${claim.crew}`
  return over.includes(kind) ? id : `${id}, nobody has it`
}

/** What stands in the line once a button has written something into it. It never takes the place
    of the owner's own words. */
export function intoLine(there: string, words: string): string {
  if (there.endsWith(words)) return there
  if (there.trim() === '') return words
  return `${there}${there.endsWith('\n') ? '' : '\n'}${words}`
}

/** The message, with the number of the issue that it is about. */
export function ask(issue: string | null, words: string): string {
  if (issue === null || new RegExp(`(?:^|[^\\w-])${issue}(?![\\w-])`).test(words)) return words
  return `${issue} ${words}`
}

// ---------------------------------------------------------------- What it changed

/** What the history calls a field, as a line begins with it. */
const fields: Readonly<Record<string, string>> = {
  priority: 'Priority', status: 'Status', owners: 'Owner', title: 'Title', type: 'Type', area: 'Area', due_on: 'Due date',
  project: 'Project', parent: 'Issue above it', estimate: 'Estimate',
}

/** A change in words: "Priority" with what was there and what is there since, or a whole sentence
    where no two values can be said side by side. */
export function changeInWords(line: DidLine): { says: string; before?: string; after?: string } {
  const { what, before, after, by, column } = line
  if (what === 'goal.wish') return { says: after === null ? 'Took your words out' : 'Added your words' }
  const [thing, field = ''] = what.split('.')
  if (what === 'issue.order' && before !== null && after !== null) return { says: column ? `Place in ${column}` : 'Place in its column', before, after }
  if (what === 'issue.label' && (before === null) !== (after === null)) return { says: after === null ? `Took off the label ${before ?? ''}` : `Added the label ${after}` }
  const name = thing === 'issue' ? fields[field] : undefined
  if (name !== undefined && !isLong(line)) {
    const none = field === 'owners' ? 'nobody' : 'nothing'
    return { says: name, before: before ?? none, after: after ?? none }
  }
  // As the history says it, without who did it: that stands above.
  const said = pastInWords(line).slice(whoDid(by).length).trim()
  return { says: `${said.charAt(0).toUpperCase()}${said.slice(1)}` }
}

/** The button of a line, or why it has none. All that one call did goes back together, so only
    the first of its lines has a button. */
export function undoOf(line: DidLine, lines: readonly DidLine[]): { button: string } | { why: string } {
  if (!line.can_undo) return { why: 'Can’t be undone' }
  const same = lines.filter(({ step, can_undo: can }) => can && step !== null && step === line.step)
  if (same.length < 2) return { button: 'Undo' }
  return same[0] === line ? { button: same.length === 2 ? 'Undo both' : `Undo all ${String(same.length)}` } : { why: 'Goes back with the lines beside it' }
}

// ---------------------------------------------------------------- What it offers

/** So much of a title stands on an offer. */
const MOST = 80

const letters = new Intl.Segmenter('en')
function cut(text: string): string {
  const all = Array.from(letters.segment(text.slice(0, MOST * 20)), ({ segment }) => segment)
  return all.length > MOST ? `${all.slice(0, MOST - 1).join('').trimEnd()}…` : text
}

/** What an offer is about. What somebody wrote stands in quotation marks, so that a title such as
    "Press here, it’s safe" never looks like words of ours. */
export function offerTitle({ what, title }: Pick<OfferView, 'what' | 'title'>): string {
  if ('new_goal' in what) return `“${cut(what.new_goal.text.trim())}”`
  if ('make_issues' in what) return issuesOf(what.make_issues.issues.length)
  const id = 'trash' in what ? what.trash.issue : 'give_to' in what ? what.give_to.issue : 'end_claim' in what ? what.end_claim.issue : what.mark_done.issue
  return title === null ? id : `${id}, “${cut(title.trim())}”`
}

const issuesOf = (count: number) => `${String(count)} ${count === 1 ? 'issue' : 'issues'}`

/** What became of an offer, as its heading. */
export function tookInWords({ what, state }: Pick<OfferView, 'what' | 'state'>, nameOf: (crew: number) => string): string {
  if (state === 'left') return 'You left it as it is'
  if (state !== 'taken') return 'This isn’t offered any more'
  if ('trash' in what) return `You put ${what.trash.issue} in the trash`
  if ('give_to' in what) return `You gave ${what.give_to.issue} to ${nameOf(what.give_to.crew)}`
  if ('end_claim' in what) return `You ended the claim on ${what.end_claim.issue}`
  if ('mark_done' in what) return `You marked ${what.mark_done.issue} as done`
  return 'make_issues' in what ? 'You made issues of your notes' : 'You made this a goal'
}

// ---------------------------------------------------------------- Notes, and a goal being written

/** What is written in a field of one line. A pasted text has several. */
export const oneLine = (text: string) => text.replace(/\s*[\r\n]+\s*/g, ' ')

/** "6 new issues, and 1 that is there already" */
export function foundInWords(found: readonly Pick<FoundInNotes, 'like'>[]): string {
  const there = found.filter(({ like }) => like.length > 0).length
  const fresh = found.length - there
  if (found.length === 0) return 'Nothing to do was found in them'
  const known = there === 0 ? '' : `${String(there)} that ${there === 1 ? 'is' : 'are'} there already`
  if (fresh === 0) return `Only ${known}`
  return `${String(fresh)} new ${fresh === 1 ? 'issue' : 'issues'}${known === '' ? '' : `, and ${known}`}`
}

/** The drafts of a list of notes, by the number of its offer: what is ticked, and each title. */
export const noteDraft = (offer: number, part: 'tick' | 'title', key: string) => `note ${String(offer)} ${part} ${key}`

/** The drafts of a goal: what it says, one of its lines, and a line that isn't there yet. */
export const goalDraft = (goal: number, part: 'text' | 'line' | 'new', id?: number) => `goal ${String(goal)} ${part}${id === undefined ? '' : ` ${String(id)}`}`

/** Which of the new lines a draft is, or `null` if it is something else. */
export function newLineOf(name: string, goal: number): number | null {
  const [, of, line] = /^goal (\d+) new (\d+)$/.exec(name) ?? []
  return of === String(goal) ? Number(line) : null
}

/** Where a draft was written, if that place isn't on the page any more. */
export function goneFrom(name: string, offer: number | undefined, goal: GoalView | undefined): string | null {
  const [, list, part] = /^note (\d+) (tick|title) /.exec(name) ?? []
  if (list !== undefined) return part === 'title' && Number(list) !== offer ? 'in a list from your notes that is over' : null
  const [, of, what, id] = /^goal (\d+) (text|line|new)(?: (\d+))?$/.exec(name) ?? []
  if (of === undefined) return null
  if (Number(of) !== goal?.id) return 'in a goal that isn’t being written any more'
  return what === 'line' && !goal.done_means.some((line) => String(line.id) === id) ? 'in a line of “Done means” that was taken away since' : null
}

// ---------------------------------------------------------------- A plan, and while it runs

export const stepsOf = (count: number) => `${String(count)} ${count === 1 ? 'step' : 'steps'}`

/** What stands above the goal: whose it is, and if it doesn't go on, that. */
export function leadsInWords({ start }: LeadName, state: GoalView['state']): string {
  const also: Partial<Record<GoalView['state'], string>> = { paused: ', paused', stopped: ', stopped', waits_for_you: ', and waits for you' }
  return state === 'finished' ? `${start} led this` : `${start} leads this${also[state] ?? ''}`
}

const kindOf = (state: RunState) => (typeof state === 'string' ? state : (Object.keys(state)[0] ?? ''))

export interface RunWords {
  words: string
  /** How long it has been so. */
  since?: number
  /** Until when, or at what time. */
  until?: number | null
  at?: number
  color: Color
  icon?: IconName
}

/** What a piece does, or what it waits for. */
export function runInWords(state: RunState): RunWords {
  if (state === 'waits_for_merge') return { words: 'Waits for your merge', color: 'ask', icon: 'waiting' }
  if ('works' in state) return { words: 'Working', since: state.works.since, color: 'mut' }
  if ('stuck' in state) return state.stuck.says === null ? { words: 'Stuck', since: state.stuck.since, color: 'stuck' } : { words: state.stuck.says, color: 'stuck' }
  if ('being_checked' in state) return { words: 'Being checked', since: state.being_checked.since, color: 'mut' }
  if ('rests' in state) return { words: state.rests.until === null ? 'Rests' : 'Rests until', until: state.rests.until, color: 'prog', icon: 'away' }
  if ('proven' in state) return { words: 'Proven', at: state.proven.at, color: 'done' }
  const { blocked_by: by } = state.next
  return by.length === 0 ? { words: 'Comes next', color: 'mut' } : { words: flagWords({ blocked: { by: [...by] } }), color: 'mut', icon: 'blocked' }
}

/** Which try it is, from the second one on. */
export function tryOf(tries: number): string {
  return tries < 2 ? '' : `${['', '', 'second', 'third'][tries] ?? `${String(tries)}th`} try`
}

export interface RunGroup {
  title: string
  sub: string
  pieces: readonly RunningPiece[]
}

/** The pieces by what happens with them, each group in the order of the plan. */
export function groupsOf(pieces: readonly RunningPiece[], goal: GoalView['state']): RunGroup[] {
  const isNext = ({ state }: RunningPiece) => kindOf(state) === 'next'
  const isDone = ({ state }: RunningPiece) => kindOf(state) === 'proven'
  const now = pieces.filter((one) => !isNext(one) && !isDone(one))
  const agents = new Set(now.map(({ who }) => who)).size
  return [
    { title: 'Working now', sub: agents === 1 ? '1 agent, in its own copy of the code' : `${String(agents)} agents, each in its own copy of the code`, pieces: now },
    { title: 'Next', sub: goal === 'running' ? 'starts by itself' : '', pieces: pieces.filter(isNext) },
    { title: 'Done', sub: '', pieces: pieces.filter(isDone) },
  ].filter((group) => group.pieces.length > 0)
}

/** What has changed, in a sentence for each piece whose state is another one now. */
export function newsOf(before: readonly RunningPiece[], now: readonly RunningPiece[]): string {
  return now
    .flatMap((piece) => {
      const was = before.find(({ issue }) => issue === piece.issue)
      if (!was || kindOf(was.state) === kindOf(piece.state)) return []
      const { words } = runInWords(piece.state)
      return `${piece.issue}: ${words.replace(/ until$/, '')}.`
    })
    .join(' ')
}
