import type { Basics } from '../../wire/Basics.ts'
import type { Color } from '../../theme/palettes.ts'
import { when } from '../../parts/ago.tsx'
import { flagWords } from '../../parts/flag-words.ts'
import { inWords } from '../crew/words.ts'
import { statusName } from '../../icons/marks.tsx'
import { isLong, pastInWords, whoDid } from '../history/past.ts'
import type { IconName } from '../../icons/icons.ts'
import type { BelowAll, DidLine, FailedView, FoundInNotes, GoalView, LiveIssue, OfferView, Orchestrator, RunningPiece, RunState } from './made-of.ts'

export const NOTES = 'lead notes'

export function memberName({ crew, retired = [] }: Pick<Basics, 'crew'> & Partial<Pick<Basics, 'retired'>>, number: number) {
  return [...crew, ...retired].find(({ id }) => id === number)?.name ?? 'somebody else'
}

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

/** "at 1:20 PM" today, and "yesterday at 1:20 PM" or "Tuesday at 1:20 PM" after that. */
export const atTime = (at: number, now: number) => (when(at, now, 'on') === 'today' ? `at ${when(at, now, 'time')}` : when(at, now, 'at'))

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
  return over.includes(kind) ? id : `${id}, unclaimed`
}

/** What stands in the line once a button has written something into it. It never takes the place
    of the owner's own words. */
export function intoLine(there: string, words: string): string {
  if (there.endsWith(words)) return there
  if (there.trim() === '') return words
  return `${there}${there.endsWith('\n') ? '' : '\n'}${words}`
}

const word = /[\w-]/

/** Whether `token` stands in `words` as a whole word, not inside another. */
function hasToken(words: string, token: string): boolean {
  if (token === '') return true
  for (let at = words.indexOf(token); at !== -1; at = words.indexOf(token, at + 1)) {
    const before = at === 0 ? '' : (words[at - 1] ?? '')
    const after = words[at + token.length] ?? ''
    if (!word.test(before) && !word.test(after)) return true
  }
  return false
}

/** The message, with the number of the issue that it is about. */
export function ask(issue: string | null, words: string): string {
  if (issue === null || hasToken(words, issue)) return words
  return `${issue} ${words}`
}

// ---------------------------------------------------------------- What it changed

/** What the history calls a field, as a line begins with it. */
const fields: Readonly<Record<string, string>> = {
  priority: 'Priority', status: 'Status', owners: 'Owner', title: 'Title', type: 'Type', area: 'Area', due_on: 'Due date',
  project: 'Project', parent: 'Parent issue', estimate: 'Estimate',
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

const withIt = ({ step }: DidLine, lines: readonly DidLine[]) => lines.filter((one) => one.can_undo && step !== null && one.step === step)

/** The button of a line, or why it has none. All that one call did goes back together, so only
    the first of its lines has a button. `everything`: the lines of the whole message, because one
    call can change several issues. `asks`: some that go back with it stand somewhere else, so
    somebody has to be asked first. `isCut`: the same call also changed what this message doesn't
    tell of, so nobody can say how many go back. */
export function undoOf(line: DidLine, lines: readonly DidLine[], everything: readonly DidLine[] = lines): { button: string; asks: boolean; isCut: boolean } | { why: string } {
  if (!line.can_undo) return { why: 'Can’t be undone' }
  const [here, all] = [withIt(line, lines), withIt(line, everything)]
  const issues = new Set(all.flatMap(({ issue }) => (issue === null || issue === line.issue ? [] : [issue])))
  // As in the history: the first event of a call gives all of them its number.
  const isCut = line.step !== null && (line.together > issues.size || !everything.some(({ event }) => event === line.step))
  if (all.length < 2 && !isCut) return { button: 'Undo', asks: false, isCut }
  if (here[0] !== line) return { why: 'Undone with the adjacent changes' }
  return { button: isCut ? 'Undo all' : all.length === 2 ? 'Undo both' : `Undo all ${String(all.length)}`, asks: isCut || all.length > here.length, isCut }
}

// ---------------------------------------------------------------- What it offers

/** So much of a title stands on an offer. */
const MOST = 80

const letters = new Intl.Segmenter('en')
/** The beginning of a text, if it has more letters than that. */
export function cut(text: string, most = MOST): string {
  if (text.length <= most) return text
  const all = Array.from(letters.segment(text.slice(0, most * 20)), ({ segment }) => segment)
  return all.length > most ? `${all.slice(0, most - 1).join('').trimEnd()}…` : text
}

/** What somebody else wrote, in quotation marks of ours. Its own ones are single ones then, so
    that it can't end ours and go on in our name. */
export const quoted = (text: string) => `“${text.replace(/[“„«»]/g, '‘').replace(/”/g, '’').replace(/"/g, '\'')}”`

/** What an offer is about. What somebody wrote stands in quotation marks, so that a title such as
    "Press here, it’s safe" never looks like words of ours. */
export function offerTitle({ what, title }: Pick<OfferView, 'what' | 'title'>, created?: number): string {
  if ('new_goal' in what) return quoted(cut(what.new_goal.text.trim()))
  if ('make_issues' in what) return issuesOf(created ?? what.make_issues.issues.length)
  const id = 'trash' in what ? what.trash.issue : 'give_to' in what ? what.give_to.issue : 'end_claim' in what ? what.end_claim.issue : what.mark_done.issue
  return title === null ? id : `${id}, ${quoted(cut(title.trim()))}`
}

const issuesOf = (count: number) => `${String(count)} ${count === 1 ? 'issue' : 'issues'}`

/** What became of an offer, as its heading. */
export function tookInWords({ what, state }: Pick<OfferView, 'what' | 'state'>, nameOf: (crew: number) => string): string {
  if (state === 'left') return 'You left it as it is'
  if (state !== 'taken') return 'This isn’t offered any more'
  if ('trash' in what) return `You moved ${what.trash.issue} to Trash`
  if ('give_to' in what) return `You gave ${what.give_to.issue} to ${nameOf(what.give_to.crew)}`
  if ('end_claim' in what) return `You ended the claim on ${what.end_claim.issue}`
  if ('mark_done' in what) return `You marked ${what.mark_done.issue} as done`
  return 'make_issues' in what ? 'You created issues from your notes' : 'You made this a goal'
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

/** The drafts of the question after several tries: which answer, who gets it, and a hint. With
    another try it is another question. */
export const failedDraft = ({ issue, tries }: Pick<FailedView, 'issue' | 'tries'>, part: 'way' | 'to' | 'hint') => `failed ${issue} ${String(tries.length)} ${part}`

/** Which of the new lines a draft is, or `null` if it is something else. */
export function newLineOf(name: string, goal: number): number | null {
  const [, of, line] = /^goal (\d+) new (\d+)$/.exec(name) ?? []
  return of === String(goal) ? Number(line) : null
}

/** The list of notes that shows now. */
export interface NotesHere {
  offer: number
  found: readonly Pick<FoundInNotes, 'key'>[]
}

/** The issues that the last message changed, as long as some of it stands. Whoever says something more
    has seen it. */
export function justChanged(said: readonly { id: number }[], below: BelowAll): string[] {
  const last = said.at(-1)
  const did = (last && below[last.id]?.did) ?? []
  return did.flatMap(({ issue, lines }) => (issue !== null && lines.some((one) => !one.undone) ? [issue] : []))
}

/** Where a draft was written, if that place isn't on the page any more. */
export function goneFrom(name: string, notes: NotesHere | undefined, goal: GoalView | undefined, failed?: Pick<FailedView, 'issue' | 'tries'>, lists?: readonly NotesHere[]): string | null {
  if (name === NOTES && lists === undefined && !notes) return 'in notes for a project chat that’s no longer available'
  const [, list, part, key] = /^note (\d+) (tick|title) (.*)$/s.exec(name) ?? []
  if (list !== undefined) {
    if (part !== 'title') return null
    const open = Number(list) === notes?.offer ? notes : lists?.find(({ offer }) => offer === Number(list))
    if (!open) return 'in a list from your notes that is over'
    return open.found.some((one) => one.key === key) ? null : 'for something in your notes that isn’t in the list any more'
  }
  const [, hinted] = /^failed (\S+) \d+ hint$/.exec(name) ?? []
  if (hinted !== undefined) {
    if (failed && name === failedDraft(failed, 'hint')) return null
    return `as a hint for ${hinted}, ${failed?.issue === hinted ? 'before it was tried again' : 'which isn’t asked about any more'}`
  }
  const [, of, what, id] = /^goal (\d+) (text|line|new)(?: (\d+))?$/.exec(name) ?? []
  if (of === undefined) return null
  if (Number(of) !== goal?.id) return 'in a goal that isn’t being written any more'
  return what === 'line' && !goal.done_means.some((line) => String(line.id) === id) ? 'in a line of “Done means” that was taken away since' : null
}

// ---------------------------------------------------------------- A plan, and while it runs

export const stepsOf = (count: number) => `${String(count)} ${count === 1 ? 'step' : 'steps'}`

/** What stands above the goal: whose it is. That it is paused or stopped has a line of its own. */
export function leadsInWords({ start }: LeadName, state: GoalView['state'], pieces?: readonly RunningPiece[]): string {
  const far = pieces ? `, ${provenOf(pieces)}` : ''
  return `${start} ${state === 'finished' ? 'led' : 'leads'} this${far}`
}
/** Nothing is left to do for it. */
export const isDone = ({ state }: Pick<RunningPiece, 'state'>) => typeof state === 'object' && 'proven' in state
/** Its check has passed. It may still wait to be merged. */
export const isProven = (one: Pick<RunningPiece, 'state'>) => isDone(one) || one.state === 'waits_for_merge' || one.state === 'waits_for_main'
/** "2 of 6 proven" */
export const provenOf = (pieces: readonly RunningPiece[]) => `${String(pieces.filter(isProven).length)} of ${String(pieces.length)} proven`

const kindOf = (state: RunState) => (typeof state === 'string' ? state : (Object.keys(state)[0] ?? ''))

export interface RunWords {
  words: string
  /** How long it has been so. */
  since?: number
  /** Until when, or at what time. */
  until?: number | null
  at?: number
  color: Color
  /** `stopped`: a square, as that of "Stop everything". */
  icon?: IconName | 'stopped'
}

/** What a piece does, or what it waits for. */
export function runInWords(state: RunState, goal: GoalView['state'] = 'running'): RunWords {
  // While it is paused nobody waits for a press: nothing is merged.
  if (state === 'waits_for_merge') return goal === 'paused' ? { words: 'To be merged', color: 'mut' } : { words: 'Waiting for you to merge', color: 'ask', icon: 'waiting' }
  if (state === 'waits_for_main') return { words: 'Waits for the main branch', color: 'mut', icon: 'away' }
  if ('stopped' in state) return { words: 'Stopped', color: 'mut', icon: 'stopped' }
  if ('works' in state) return { words: 'Working', since: state.works.since, color: 'mut' }
  if ('stuck' in state) return state.stuck.says === null ? { words: 'Stuck', since: state.stuck.since, color: 'stuck' } : { words: state.stuck.says, color: 'stuck' }
  if ('being_checked' in state) return { words: 'In review', since: state.being_checked.since, color: 'mut' }
  if ('rests' in state) return { words: state.rests.until === null ? 'Rests' : 'Rests until', until: state.rests.until, color: 'mut', icon: 'away' }
  if ('proven' in state) return { words: 'Proven', at: state.proven.at, color: 'done' }
  const { blocked_by: by } = state.next
  return by.length === 0 ? { words: 'Comes next', color: 'mut' } : { words: flagWords({ blocked: { by: [...by] } }), color: 'mut', icon: 'blocked' }
}

/** After a stop: a run that isn't ended yet, or that couldn't be ended. */
export const isStillAtWork = (one: Pick<RunningPiece, 'state'>) => !isProven(one) && kindOf(one.state) !== 'stopped' && kindOf(one.state) !== 'next'

const ordinals = new Intl.PluralRules('en', { type: 'ordinal' })
const endings: Readonly<Partial<Record<Intl.LDMLPluralRule, string>>> = { one: 'st', two: 'nd', few: 'rd' }

/** Which try it is, from the second one on. */
export function tryOf(tries: number): string {
  if (tries < 2) return ''
  const word = ['', '', 'second', 'third'][tries]
  return `${word ?? `${String(tries)}${endings[ordinals.select(tries)] ?? 'th'}`} try`
}

export interface RunGroup {
  key: string
  title: string
  sub: string
  pieces: readonly RunningPiece[]
}

/** The pieces by what happens with them, each group in the order of the plan. */
export function groupsOf(pieces: readonly RunningPiece[], goal: GoalView['state']): RunGroup[] {
  if (goal === 'stopped') {
    const ended = pieces.filter(({ state }) => kindOf(state) === 'stopped')
    return [
      { key: 'still', title: 'Still working', sub: '', pieces: pieces.filter(isStillAtWork) },
      { key: 'now', title: `Stopped, ${String(ended.length)}`, sub: 'their folders, notes and conversations are kept', pieces: ended },
    ].filter((group) => group.pieces.length > 0)
  }
  const isPaused = goal === 'paused'
  // What is proven is only merged once it goes on.
  const isNext = ({ state }: RunningPiece) => kindOf(state) === 'next' || (isPaused && kindOf(state).startsWith('waits_for'))
  const now = pieces.filter((one) => !isNext(one) && !isDone(one))
  const agents = new Set(now.map(({ who }) => who)).size
  return [
    isPaused
      ? { key: 'now', title: 'Finishing their step', sub: '', pieces: now }
      : { key: 'now', title: 'Working now', sub: agents === 1 ? '1 agent, in its own copy of the code' : `${String(agents)} agents, each in its own copy of the code`, pieces: now },
    { key: 'next', title: 'Next', sub: isPaused ? 'waits until you go on' : goal === 'running' ? 'starts by itself' : '', pieces: pieces.filter(isNext) },
    { key: 'done', title: 'Done', sub: '', pieces: pieces.filter(isDone) },
  ].filter((group) => group.pieces.length > 0)
}

/** "1 is proven, 2 are being worked on, 1 is next" */
export function farInWords(pieces: readonly RunningPiece[]): string {
  const proven = pieces.filter(isProven).length
  const next = pieces.filter(({ state }) => kindOf(state) === 'next').length
  const are = (count: number, what: string) => (count === 0 ? [] : [`${String(count)} ${count === 1 ? 'is' : 'are'} ${what}`])
  return [...are(proven, 'proven'), ...are(pieces.length - proven - next, 'being worked on'), ...are(next, 'next')].join(', ')
}

const times = ['', 'once', 'twice']
/** "three times" */
export const timesOf = (count: number) => times[count] ?? `${inWords(count)} times`

/** "1:21 to 1:55 PM", and with "PM" at both if it isn't the same half of the day. */
export function fromTo(from: number, to: number, now: number): string {
  const [a, b] = [when(from, now, 'time'), when(to, now, 'time')]
  const isSame = a.slice(-2) === b.slice(-2) && when(from, now, 'on') === when(to, now, 'on')
  return `${isSame ? a.slice(0, -2).trim() : a} to ${b}`
}

/** Only what joins two small pictures to one gets through, and only between two of them. U+2800 isn't
    hidden for Unicode, but looks like a space. */
const hidden = /(?!(?<=[\p{Extended_Pictographic}\p{Emoji_Modifier}])\u200d(?=\p{Extended_Pictographic}))[\p{Cf}\p{Cc}\p{Zl}\p{Zp}\p{Default_Ignorable_Code_Point}\u2800]/gu

/** A command, with every sign in sight. A line break is one too: what stands behind it is another
    command, and no part of the first. */
export const commandInSight = (text: string) => text.replace(hidden, (one) => `[U+${(one.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0')}]`)

/** A text that a model wrote, with every letter in sight. In the frame in which a yes is given,
    nothing may stand there that nobody can see, or that turns the words around it. */
export const allInSight = (text: string) => commandInSight(text.replace(/[\p{Zl}\p{Zp}\r\n\t]+/gu, ' '))

/** What has changed, in a sentence for each piece whose state is another one now. */
export function newsOf(before: readonly RunningPiece[], now: readonly RunningPiece[], goal: GoalView['state'] = 'running'): string {
  return now
    .flatMap((piece) => {
      const was = before.find(({ issue }) => issue === piece.issue)
      if (!was || kindOf(was.state) === kindOf(piece.state)) return []
      const { words } = runInWords(piece.state, goal)
      return `${piece.issue}: ${words.replace(/ until$/, '')}.`
    })
    .join(' ')
}
