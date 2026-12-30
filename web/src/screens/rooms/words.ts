import { when } from '../../parts/ago.tsx'
import { listed } from '../../parts/listed.ts'
import { clean } from '../../parts/markdown.tsx'
import type { Color } from '../../theme/palettes.ts'
import type { AskView } from '../../wire/AskView.ts'
import type { Handoff } from '../../wire/Handoff.ts'
import type { AgentNow, CircleView, Line, Ms, Name, NamedView, RoomId, SaidId, SaidView, Why } from './made-of.ts'

// What the rooms say, in words. Everything in here is a function of what it is given.

/** A room as one word: the key of a line, and what its drafts are about. An issue's room has the
    drafts of its issue, because what is written there is a comment on it. */
export function roomKey(room: RoomId): string {
  if (room === 'everyone') return 'room-everyone'
  if ('project' in room) return `room-project-${String(room.project)}`
  if ('issue' in room) return room.issue
  if ('one' in room) return `room-one-${String(room.one)}`
  return `room-pair-${room.pair.toSorted((a, b) => a - b).join('-')}`
}

/** As agents write it: `c812` for a comment, `m41` for any other message. */
export function saidKey(id: SaidId): string {
  return 'comment' in id ? `c${String(id.comment)}` : `m${String(id.message)}`
}

/** What identifies any line of a room: a message, a question, or a handoff. */
export function lineKey(line: Line): string {
  if ('said' in line) return saidKey(line.said.id)
  if ('asks' in line) return `ask ${String(line.asks.id)}`
  return `handoff ${String(line.handoff.at)} ${line.handoff.by}`
}

/** When a line happened, in UTC milliseconds. */
export function lineAt(line: Line): Ms {
  if ('said' in line) return line.said.at
  if ('asks' in line) return line.asks.asked_at
  return line.handoff.at
}

/** Whether the owner wrote it. Somebody outside can call themselves whatever they like, so that is
    asked first, here and in `writerOf`. */
export const isOwn = ({ by, outside }: Pick<SaidView, 'by' | 'outside'>): boolean => !outside && by === 'owner'

/** The one of the crew who wrote it. Nobody, if it came from outside. */
export function writerOf<A extends { name: string }>({ by, outside }: Pick<SaidView, 'by' | 'outside'>, crew: readonly A[]): A | undefined {
  return outside ? undefined : crew.find(({ name }) => name === by)
}

// ---------- Talks ----------

/** What stands for itself in a room: a message with the answers below it, a question, a handoff. */
export type Entry = { key: string; at: Ms } & (
  | { is: 'talk'; said: SaidView; answers: SaidView[] }
  | { is: 'asks'; ask: AskView }
  | { is: 'handoff'; handoff: Handoff }
)

/** The lines of a room, with each answer below what it answers. That is one step deep: an answer
    to an answer stands in the same place. If the beginning of a talk isn't on the page, its answers
    stand for themselves. */
export function talksOf(lines: readonly Line[]): Entry[] {
  const said = new Map(lines.flatMap((line) => ('said' in line ? [[saidKey(line.said.id), line.said] as const] : [])))
  /** What each one began with, once somebody went up to it: two agents make a long chain, in which
      each answers the one before. */
  const begins = new Map<SaidView, SaidView>()
  const beginOf = (one: SaidView): SaidView => {
    const way = new Set<SaidView>()
    let now = one
    while (now.answers && !way.has(now) && !begins.has(now)) {
      way.add(now)
      const before = said.get(saidKey(now.answers))
      if (!before) break
      now = before
    }
    const first = begins.get(now) ?? now
    for (const each of way) begins.set(each, first)
    return first
  }
  const entries: Entry[] = []
  const talks = new Map<SaidView, SaidView[]>()
  for (const line of lines) {
    if ('asks' in line) entries.push({ is: 'asks', key: lineKey(line), at: lineAt(line), ask: line.asks })
    else if ('handoff' in line) entries.push({ is: 'handoff', key: lineKey(line), at: lineAt(line), handoff: line.handoff })
    else {
      const first = beginOf(line.said)
      const answers = talks.get(first)
      if (first !== line.said && answers) answers.push(line.said)
      else {
        // Its beginning comes later in the list, or it is a circle: nothing is ever left out.
        const own: SaidView[] = []
        talks.set(line.said, own)
        entries.push({ is: 'talk', key: saidKey(line.said.id), at: line.said.at, said: line.said, answers: own })
      }
    }
  }
  return entries
}

export const isSettled = (entry: Entry): boolean => entry.is === 'talk' && entry.said.settled !== null

export function howMany(count: number, one: string, more = `${one}s`): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? one : more}`
}

/** Whether there is a settled talk among them. */
export const hasSettled = (lines: readonly Line[]): boolean => lines.some((line) => 'said' in line && line.said.settled !== null)

/** "Settled by you, 3 answers" */
export function settledSaid(by: string, answers: number): { who: string; many: string } {
  return { who: `Settled by ${by === 'owner' ? 'you' : by}`, many: answers === 0 ? 'no answers' : howMany(answers, 'answer') }
}

/** The first words of a talk, for its one line. */
export function beginning(text: string): string {
  // As `Markdown` shows it: without the letters that nobody sees, and that turn others around.
  const [first = ''] = clean(text).trim().split(/\r?\n/)
  const letters = Array.from(first)
  if (letters.length <= 60) return first
  const start = letters.slice(0, 60).join('')
  // Not in the middle of a word, unless there is only that one.
  const whole = /\s/.test(letters[60] ?? '') ? start : start.replace(/\s+\S*$/, '')
  return `${whole.trimEnd()}…`
}

// ---------- Times inside a sentence ----------

const isToday = (at: Ms, now: Ms) => when(at, now, 'day') === 'Today'

/** "at 4:10 PM", "tomorrow at 9:00 AM", "on Tuesday at 7:00 PM" */
export function atTime(at: Ms, now: Ms): string {
  if (isToday(at, now)) return `at ${when(at, now, 'time')}`
  const said = when(at, now, 'at')
  return /^(yesterday|tomorrow) /.test(said) ? said : `on ${said}`
}

/** Behind "until": "4:10 PM", "tomorrow", "Tuesday", "January 9" */
export function untilDay(at: Ms, now: Ms): string {
  return isToday(at, now) ? when(at, now, 'time') : when(at, now, 'at').replace(/ at \S+\s[AP]M$/, '')
}

// ---------- Who hears it, and when ----------

/** Why somebody would hear a message of the owner's only later. */
export function whyOf({ shift, finished_at: finished }: Pick<AgentNow, 'shift' | 'finished_at'>): Why {
  if (typeof shift === 'object' && 'resting' in shift) return { resting: shift.resting.until }
  if (typeof shift === 'object' && 'out_of_plan' in shift) return { resting: shift.out_of_plan.until }
  if (shift === 'off') return 'off_shift'
  return finished === null ? 'working' : { finished }
}

/** When somebody hears of it, behind "hears it". */
function hearsWhen(why: Why, now: Ms): string {
  if (why === 'working') return 'at its next step'
  if (why === 'off_shift') return 'when it is back'
  if (why === 'full') return 'later, with the others'
  if ('finished' in why) return 'when it goes on'
  return why.resting === null || why.resting <= now ? 'when it is back' : atTime(why.resting, now)
}

/** Beside a name in the list, before anything is sent. */
export function choiceSaid(agent: Pick<AgentNow, 'shift' | 'finished_at'>, now: Ms): string {
  const why = whyOf(agent)
  const hears = `hears it ${hearsWhen(why, now)}`
  if (why === 'working' || why === 'full') return 'Hears it at its next step'
  if (why === 'off_shift') return `Not on shift, ${hears}`
  if ('finished' in why) return `Finished, ${hears}`
  return `${typeof agent.shift === 'object' && 'out_of_plan' in agent.shift ? 'Out of plan' : 'Resting'}, ${hears}`
}

/** What everybody is called in a sentence, by the kind of the room. */
const everybodyIn = (room: RoomId) => (room === 'everyone' ? 'Everybody' : 'Everybody here')

export interface Hearing {
  room: RoomId
  /** The agents that are named, each once. */
  named: readonly AgentNow[]
  /** Everybody is named. */
  everybody: boolean
  /** Who has the issue of this room, if somebody does. */
  holder: AgentNow | undefined
  /** Whoever has the issue is named, and not by their own name. */
  asHolder: boolean
  /** Who the two are, in a talk of two. */
  both: readonly AgentNow[]
  /** Two agents went back and forth here, and aren't told any more. */
  circle: boolean
  /** The text is too long to read in time, so nobody is told by a name in it. */
  tooLong?: boolean
}

/** Below the field: who hears this, and when. It says the truth about what would be sent now. */
export function hearingSaid({ room, named, everybody, holder, asHolder, both, circle, tooLong = false }: Hearing, now: Ms): string {
  if (typeof room === 'object' && 'one' in room) return hearSentences(both, now, 'it')
  if (typeof room === 'object' && 'pair' in room) {
    if (both.length === 2 && both.every((one) => whyOf(one) === 'working')) return 'Both hear it at their next step.'
    return hearSentences(both, now, 'it')
  }
  const whyLong = tooLong ? 'This text is too long to read in time, so nobody is told by a name. ' : ''
  if (circle && named.length === 0 && !everybody && !asHolder) return `${whyLong}A word from you, and they hear of each other again.`
  if (everybody) return 'Everybody who is on shift hears this at their next step.'
  // What is said on an issue goes to whoever has it, also if nobody is named.
  const isTold = typeof room === 'object' && 'issue' in room && named.length === 0 && holder !== undefined
  const tells = [...named, ...(holder && (asHolder || isTold) && !named.some(({ id }) => id === holder.id) ? [holder] : [])]
  if (tells.length === 0) {
    if (tooLong) return `${whyLong}${everybodyIn(room)} reads it the next time they look.`
    const nobody = asHolder ? 'Nobody has it now. Whoever takes it hears this first. ' : ''
    return `${nobody}${everybodyIn(room)} reads it the next time they look.${asHolder ? '' : ' To reach one at its next step, write @ and the name.'}`
  }
  return `${whyLong}${hearSentences(tells, now, 'this')} Everybody else reads it the next time they look.`
}

/** One sentence for all who hear it at the same moment. */
function hearSentences(agents: readonly AgentNow[], now: Ms, what: string): string {
  const groups = new Map<string, string[]>()
  for (const one of agents) {
    const hears = hearsWhen(whyOf(one), now)
    groups.set(hears, [...(groups.get(hears) ?? []), one.name])
  }
  return [...groups]
    .map(([hears, names]) =>
      names.length === 1
        ? `${names[0] ?? ''} hears ${what} ${hears}.`
        : `${listed(names)} hear ${what} ${hears.replace('its', 'their').replace('it is back', 'they are back').replace('it goes on', 'they go on')}.`,
    )
    .join(' ')
}

// ---------- How far a message got ----------

export interface Reach {
  key: string
  /** The number of the agent, for its face. */
  crew: number | null
  name: string
  mark: 'check' | 'comment' | 'away' | 'pause'
  /** "Read 2:54 PM" */
  state: string
  /** "Hasn’t read it yet" */
  more: string | null
  /** All of it as one sentence, if it stands alone. */
  sentence: string
  /** It has finished, and nothing wakes it: the owner can carry a line to it. */
  isFinished: boolean
}

/** Who a name is, in words. */
export function nameSaid(who: Name, name: string | undefined, issue: string | undefined): string {
  if (name !== undefined) return name
  if (who === 'holder') return issue === undefined ? 'Whoever has it' : `Whoever has ${issue}`
  if (who === 'everybody') return 'Everybody here'
  return who === 'owner' ? 'You' : 'An agent that isn’t in the crew any more'
}

export function reachOf({ who, to, state }: NamedView, name: string | undefined, issue: string | undefined, now: Ms): Reach {
  const called = nameSaid(who, name, issue)
  const base = { key: `${JSON.stringify(who)} ${String(to)}`, crew: to, name: called, isFinished: false }
  if ('read' in state) return { ...base, mark: 'check', state: `Read ${when(state.read, now, 'near')}`, more: null, sentence: `${called} read it ${atTime(state.read, now)}.` }
  if ('told' in state) {
    return { ...base, mark: 'comment', state: `Told ${when(state.told, now, 'near')}`, more: 'Hasn’t read it yet', sentence: `${called} was told ${atTime(state.told, now)}, and hasn’t read it yet.` }
  }
  if ('not_told' in state) {
    const why = state.not_told === 'rounds' ? 'The two went back and forth, and nothing changed' : 'Talk between agents is off'
    return { ...base, mark: 'pause', state: 'Isn’t told', more: why, sentence: `${called} isn’t told of this. ${why}.` }
  }
  const { waits: why } = state
  const hears = `it ${hearsWhen(why, now)}`
  if (typeof why === 'object' && 'finished' in why) {
    return { ...base, mark: 'pause', state: 'Not told yet', more: `Finished ${atTime(why.finished, now)}`, sentence: `${called} finished ${atTime(why.finished, now)}. It hears this when it goes on.`, isFinished: true }
  }
  return { ...base, mark: 'away', state: 'Not told yet', more: `Hears ${hears}`, sentence: `${called} gets this ${hearsWhen(why, now)}.` }
}

/** Below a message of an agent there is less to say: only what the owner may wonder about. */
export function agentsReach(said: SaidView, answers: readonly SaidView[], nameOf: (crew: number) => string | undefined, issue: string | undefined, now: Ms): Reach | { answered: string } | null {
  const [first, ...others] = said.names
  if (!first || others.length > 0 || said.outside) return null
  const name = first.to === null ? undefined : nameOf(first.to)
  if (name !== undefined && ('told' in first.state || 'read' in first.state)) {
    const answer = answers.find(({ by, outside }) => by === name && !outside)
    if (!answer) return null
    const minutes = Math.round((answer.at - said.at) / 60_000)
    const took = minutes < 1 ? 'in less than a minute' : minutes < 120 ? `in ${howMany(minutes, 'minute')}` : `in ${howMany(Math.round(minutes / 60), 'hour')}`
    return { answered: `${name} got this at its next step and answered ${took}.` }
  }
  if ('waits' in first.state || ('not_told' in first.state && first.state.not_told === 'talk_off')) return reachOf(first, name, issue, now)
  return null
}

// ---------- Who is there ----------

export interface NowSaid {
  words: string
  color: Color
}

/** What an agent is doing, beside its name in a room. */
export function nowSaid(agent: AgentNow, room: RoomId, now: Ms): NowSaid {
  const { shift, stuck, waiting_on_you: isAsking, checks, leads, finished_at: finished } = agent
  const plain = (words: string): NowSaid => ({ words, color: 'mut' })
  if (typeof shift === 'object' && 'resting' in shift) return plain(shift.resting.until === null ? 'Resting' : `Resting until ${untilDay(shift.resting.until, now)}`)
  if (typeof shift === 'object' && 'out_of_plan' in shift) return plain(`Out of plan until ${untilDay(shift.out_of_plan.until, now)}`)
  if (shift === 'off') return plain('Not on shift')
  const here = typeof room === 'object' && 'issue' in room ? room.issue : undefined
  const has = holdsOf(shift)
  if (stuck !== null) return { words: stuck === here ? `Has ${stuck}, and is stuck` : `Stuck on ${stuck}`, color: 'stuck' }
  if (isAsking) return { words: 'Waiting on you', color: 'ask' }
  if (here !== undefined && has.includes(here)) return plain(`Has ${here}`)
  if (finished !== null) return plain(`Finished ${atTime(finished, now)}`)
  if (leads !== null) return plain(typeof room === 'object' && 'project' in room ? 'Leads this project' : `Leads ${leads}`)
  const [first] = has
  if (first !== undefined) return plain(typeof shift === 'object' && 'quiet' in shift ? `Quiet on ${first}` : `Working on ${first}`)
  return plain(checks === null ? 'Has nothing now' : `Checking ${checks}`)
}

/** The issues that it has, wherever it is by now. */
export function holdsOf(shift: AgentNow['shift']): readonly string[] {
  if (typeof shift === 'string') return []
  if ('working' in shift) return shift.working
  if ('quiet' in shift) return shift.quiet
  return 'resting' in shift ? shift.resting.holds : shift.out_of_plan.holds
}

export function isAway({ shift }: Pick<AgentNow, 'shift'>): boolean {
  return shift === 'off' || (typeof shift === 'object' && ('resting' in shift || 'out_of_plan' in shift))
}

/** The groups at the right of a room. */
export function groupsOf(room: RoomId, agents: readonly AgentNow[]): { title: string; agents: readonly AgentNow[] }[] {
  const titled = (title: string, some: readonly AgentNow[]) => (some.length === 0 ? [] : [{ title: `${title}, ${String(some.length)}`, agents: some }])
  if (room === 'everyone') return [...titled('On shift', agents.filter((one) => !isAway(one))), ...titled('Away', agents.filter(isAway))]
  if ('pair' in room) return [{ title: 'The two of them', agents }]
  return titled('project' in room ? 'Works here' : 'In this room', agents)
}

/** Beside the name of the room: "9 agents from 4 makers, and you". */
export function whoIsIn(room: RoomId, agents: readonly AgentNow[]): { many: string; makers: string } {
  if (typeof room === 'object' && 'pair' in room) return { many: 'Only these two, and you', makers: '' }
  if (agents.length === 0) return { many: 'Only you', makers: '' }
  const makers = new Set(agents.map(({ family }) => family)).size
  const says = makers > 2 && !(typeof room === 'object' && 'project' in room)
  return { many: howMany(agents.length, 'agent'), makers: says ? ` from ${String(makers)} makers` : '' }
}

// ---------- Back and forth ----------

export function circleSaid({ between: [a, b], rounds }: Pick<CircleView, 'between' | 'rounds'>): string {
  return `${a} and ${b} went back and forth ${rounds === 1 ? 'once' : `${String(rounds)} times`}`
}

export function circleWhy({ room, room_name: name }: Pick<CircleView, 'room' | 'room_name'>): string {
  const nothing = typeof room === 'object' && 'issue' in room ? `Nothing has changed on ${name} in between.` : 'Nothing else happened there in between.'
  return `${nothing} So Nonlinear doesn’t tell them about each other’s messages any more. What they write is kept.`
}
