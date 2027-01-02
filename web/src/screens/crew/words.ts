import type { Color } from '../../theme/palettes.ts'
import type { CrewMember } from '../../wire/CrewMember.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import programs from '../../wire/programs.json' with { type: 'json' }
import type { AiProgram } from '../../wire/AiProgram.ts'
import { flagKind } from '../../icons/marks.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { AgentWork } from '../../wire/AgentWork.ts'
import { finishes } from '../issues/finishes.ts'

/** The same stable reference as limits::key, including the usual sign-in. */
export const planRef = (program: AiProgram, id: number | null) => program + (id === null ? '' : `/${String(id)}`)

/** What becomes of an agent's issues when it is retired, as when it lets go of them: only
    what is in progress goes back to To do. Whatever else it has stays in its status, without
    anybody on it. `seen` are all the issues that the question names. */
export function whenRetired({ has, checks, owns, lately }: Pick<AgentWork, 'has' | 'checks' | 'owns' | 'lately'>, name: string) {
  const ids = (rows: readonly IssueRow[]) => rows.map(({ id }) => id)
  const back = ids(has.filter(({ status_kind }) => status_kind === 'progress'))
  const stays = ids(has.filter(({ status_kind }) => status_kind !== 'progress'))
  // Each issue appears only once in AgentWork, even when the agent also owns it.
  const also = [...has, ...checks, ...lately.map(({ row }) => row)].filter((row) => !finishes(row.status_kind) && row.owners.includes(name))
  const owned = [...owns, ...also]
  const seen = [...new Set([...back, ...stays, ...ids(checks), ...ids(owned)])]
  const alone = ids(owned.filter((row) => row.owners.length <= 1))
  const shared = ids(owned.filter((row) => row.owners.length > 1))
  return { back, stays, checks: ids(checks), owns: alone, shared, seen }
}

export interface Doing {
  /** In the strip: "Working". */
  word: string
  /** In the list: "Working on TST-14". */
  words: string
  color: Color
}

// Only for display. Editing the agent still changes its next run.
export function runningAs({ crew, plan }: Pick<CrewMember, 'crew' | 'plan'>): CrewView {
  return plan ? { ...crew, account: plan.account, family: plan.family } : crew
}

/** What an agent was moved to while it works. Its run stays where it began, and without a word of this the
    move would look as if nothing had come of it. */
export function fromNextStart({ crew, plan }: Pick<CrewMember, 'crew' | 'plan'>): string | undefined {
  if (!plan || crew.account === plan.account) return undefined
  return crew.account === null ? 'Choose an account before its next start' : `Switches to ${crew.account} at its next start`
}

// A resting agent still holds its issues. They don’t mean it’s working.
export function doingFor({ work, crew, plan }: CrewMember, isAskedToStop = false): Doing {
  if (plan?.resting && !isAskedToStop) {
    const word = plan.out_of_plan ? 'Out of plan' : 'Resting'
    return { word, words: word, color: plan.out_of_plan ? 'stuck' : 'mut' }
  }
  return doingNow(work, crew.on_shift, isAskedToStop)
}

/** What an agent is doing right now. Whoever isn't on shift isn't working, whatever it still
    has. Then what needs the owner comes first. `isAskedToStop`: the owner stopped everything, and
    opened this one by hand. Nonlinear can't end that, so it says so until it has stopped. */
export function doingNow(work: AgentWork, isOnShift: boolean, isAskedToStop = false): Doing {
  if (!isOnShift) return { word: 'Not on shift', words: 'Not on shift', color: 'mut' }
  if (isAskedToStop) return { word: 'Stop requested', words: 'Stop requested', color: 'prog' }
  const flagged = (kind: string) => work.has.find(({ flags }) => flags.some((flag) => flagKind(flag) === kind))
  const on = (word: string, row: IssueRow, color: Color) => ({ word, words: `${word} on ${row.id}`, color })
  const stuck = flagged('stuck')
  if (stuck) return on('Stuck', stuck, 'stuck')
  // A question about something else doesn't hold up what it works on.
  const isFree = work.has.length + work.checks.length === 0
  if (flagged('waiting_on_you') || (isFree && work.waiting_on_you > 0)) return { word: 'Waiting on you', words: 'Waiting on you', color: 'ask' }
  const quiet = flagged('running_quiet')
  if (quiet) return on('Quiet', quiet, 'prog')
  const [has] = work.has
  if (has) return on('Working', has, 'ink')
  const [checks] = work.checks
  if (checks) return { word: 'Checking', words: `Checking ${checks.id}`, color: 'ink' }
  return { word: 'On shift', words: 'Has nothing now', color: 'mut' }
}

/** Two names are the same if they only differ in capitals, or in how a letter is put
    together. The server has the last word. */
const alike = (name: string) => name.trim().normalize('NFKC').toLocaleLowerCase('en')
const LONGEST = 100
type Named = Pick<CrewView, 'id' | 'name'>

/** Why somebody can't have this name, and what to do. Nothing if it can, or while there is
    nothing yet. */
export function nameTrouble(
  name: string,
  { crew, retired, own }: { crew: readonly Named[]; retired: readonly Named[]; own?: number | undefined },
): string | undefined {
  const same = alike(name)
  const has = (all: readonly Named[]) => all.find((one) => one.id !== own && alike(one.name) === same)
  if (same === '') return undefined
  const held = has(crew)
  if (held) return `${held.name} is in the crew already. Choose another name.`
  const away = has(retired)
  if (away) return `${away.name} is retired. Reactivate this agent or choose another name.`
  if (same === 'owner' || same === 'system') return 'Nonlinear uses this name itself. Choose another name.'
  // Counted as the server does.
  if (Array.from(name.trim()).length > LONGEST) return `Use up to ${String(LONGEST)} letters.`
  return undefined
}

/** A name as one word of a command. */
export function asWord(name: string): string {
  return /^[\w.][\w.-]*$/.test(name) ? name : `'${name.replaceAll("'", String.raw`'\''`)}'`
}

/** What a program is called, the command that starts it, and whose sign-in it opens. */
export { programs }
export const programIds = Object.keys(programs) as AiProgram[]
export const untried = 'Not tried yet. It may not work.'

const small = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
/** Small numbers as words, as one writes them in a sentence. */
export function inWords(count: number): string {
  return small[count] ?? String(count)
}
