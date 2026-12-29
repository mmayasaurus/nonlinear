import type { Color } from '../../theme/palettes.ts'
import { flagWords } from '../../parts/flag-words.ts'
import { statusName } from '../../icons/marks.tsx'
import type { LiveIssue, Orchestrator } from './made-of.ts'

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
