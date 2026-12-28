import type { Color } from '../../theme/palettes.ts'
import type { CrewView } from '../../wire/CrewView.ts'
import type { AiProgram } from '../../wire/AiProgram.ts'
import { flagKind } from '../../icons/marks.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { AgentWork } from './types.ts'

/** "agent-a", "agent-a and agent-b", "agent-a, agent-b and agent-c". */
export function inARow(names: readonly string[]): string {
  const last = names.at(-1) ?? ''
  return names.length < 2 ? last : `${names.slice(0, -1).join(', ')} and ${last}`
}

/** The same, but of many only the first three: "TST-1, TST-2, TST-3 and 77 more". */
export function someOf(names: readonly string[]): string {
  if (names.length <= 3) return inARow(names)
  return `${names.slice(0, 3).join(', ')} and ${String(names.length - 3)} more`
}

/** What becomes of an agent's issues when it is retired, as when it lets go of them: only
    what is in progress goes back to To do. Whatever else it has stays in its status, without
    anybody on it. `seen` are all the issues that the question names. */
export function whenRetired({ has, checks, owns }: Pick<AgentWork, 'has' | 'checks' | 'owns'>) {
  const ids = (rows: readonly IssueRow[]) => rows.map(({ id }) => id)
  const back = ids(has.filter(({ status_kind }) => status_kind === 'progress'))
  const stays = ids(has.filter(({ status_kind }) => status_kind !== 'progress'))
  const seen = [...new Set([...back, ...stays, ...ids(checks), ...ids(owns)])]
  return { back, stays, checks: ids(checks), owns: ids(owns), seen }
}

export interface Doing {
  /** In the strip: "Working". */
  word: string
  /** In the list: "Working on TST-14". */
  words: string
  color: Color
}

/** What an agent is doing right now. Whoever isn't on shift isn't working, whatever it still
    has. Then what needs the owner comes first. */
export function doingNow(work: AgentWork, isOnShift: boolean): Doing {
  if (!isOnShift) return { word: 'Not on shift', words: 'Not on shift', color: 'mut' }
  const flagged = (kind: string) => work.has.find(({ flags }) => flags.some((flag) => flagKind(flag) === kind))
  const on = (word: string, row: IssueRow, color: Color) => ({ word, words: `${word} on ${row.id}`, color })
  const stuck = flagged('stuck')
  if (stuck) return on('Stuck', stuck, 'stuck')
  if (work.waiting_on_you > 0) return { word: 'Waiting on you', words: 'Waiting on you', color: 'ask' }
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

/** Why somebody can't have this name, and what to do. Nothing if it can, or while there is
    nothing yet. */
export function nameTrouble(
  name: string,
  { crew, retired, own }: { crew: readonly CrewView[]; retired: readonly CrewView[]; own?: number | undefined },
): string | undefined {
  const same = alike(name)
  const has = (all: readonly CrewView[]) => all.find((one) => one.id !== own && alike(one.name) === same)
  if (same === '') return undefined
  const held = has(crew)
  if (held) return `${held.name} is in the crew already. Choose another name.`
  const away = has(retired)
  if (away) return `${away.name} is retired. Bring it back, or choose another name.`
  if (same === 'owner' || same === 'system') return 'Nonlinear uses this name itself. Choose another name.'
  // Counted as the server does.
  if (Array.from(name.trim()).length > LONGEST) return `A name can have ${String(LONGEST)} letters at most.`
  return undefined
}

/** A name as one word of a command. */
export function asWord(name: string): string {
  return /^[\w.][\w.-]*$/.test(name) ? name : `'${name.replaceAll("'", String.raw`'\''`)}'`
}

/** What a program is called, the command that starts it, and whose sign-in it opens. */
export const programs: Record<AiProgram, { name: string; command: string; maker: string }> = {
  claude: { name: 'Claude', command: 'claude', maker: 'Anthropic' },
  codex: { name: 'Codex', command: 'codex', maker: 'OpenAI' },
  antigravity: { name: 'Antigravity', command: 'agy', maker: 'Google' },
}

const small = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten']
/** Small numbers as words, as one writes them in a sentence. */
export function inWords(count: number): string {
  return small[count] ?? String(count)
}
