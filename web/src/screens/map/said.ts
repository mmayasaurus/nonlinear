import { few } from '../../parts/listed.ts'
import { flagKind } from '../../icons/marks.tsx'
import type { Known } from '../issues/view.ts'
import { rowSaid } from '../issues/words.tsx'
import type { Chain, Measure } from './chain.ts'
import type { LinkedRow, Tie } from './links.ts'
import type { Box, Outline } from './outline.ts'

// What the map says in words. It isn't only for eyes, so everything that a line or a color shows
// is said here too.

const counted = (count: number, one: string) => `${String(count)} ${one}${count === 1 ? '' : 's'}`

/** "Longest chain, 5 steps" */
export function chainHead({ length }: Chain, measure: Measure): string {
  return `Longest chain, ${counted(length, measure === 'days' ? 'day' : 'step')}`
}

/** With what the work can begin, and what hangs on that. `begins` is the row of that one. In the
    smallest window there is no room for the `rest`. What is `undated` always stands there. */
export function chainNote({ chain, begins, heldBy, cut, alone }: Outline, row: LinkedRow | undefined): { short: string; rest: string; undated: string } {
  const [first] = chain.ids
  const isStuck = row?.flags.includes('stuck') ?? false
  const beginsWith = (lead: string) => (row ? `${lead} ${row.id}${isStuck ? ', and that one is stuck' : ''}.` : '')
  const follow = begins?.follow ?? 0
  const rest = follow === 0 || !row ? '' : `${isStuck ? 'Once it moves' : 'Once it is finished'}, ${String(follow)} other ${follow === 1 ? 'issue' : 'issues'} can follow.`
  const none = chain.undated === 1 ? '1 of its issues has no start or no due date, so it' : `${String(chain.undated)} of its issues have no start or no due date, so each`
  const undated = chain.undated > 0 ? `${none} counts as 1 day.` : ''
  if (first === undefined) return { short: beginsWith('What can begin is'), rest, undated }
  if (heldBy.length === 0) return { short: beginsWith('It begins with'), rest, undated }
  const held = `It can’t begin: ${first} waits for ${few(heldBy)}, and ${heldBy.length === 1 ? 'that one waits' : 'those wait'} in a circle.`
  // Where not all is drawn, something else could begin all the same. What has no line can, too.
  const nothingElse = cut.length > 0 || alone > 0 ? '' : 'Nothing else here can begin either.'
  return { short: [held, row ? beginsWith('What can begin is') : nothingElse].filter(Boolean).join(' '), rest, undated }
}

/** What isn't drawn, because no line leads there. */
export function aloneSaid(count: number): string {
  if (count === 0) return ''
  return count === 1 ? '1 more issue waits for nothing, and nothing waits for it.' : `${count.toLocaleString('en-US')} more issues wait for nothing, and nothing waits for them.`
}

interface AboutBox {
  box: Box
  /** How many steps the longest chain has. */
  steps: number
  isInCircle: boolean
  /** Its team by name, if it is another one than that of most issues here. */
  team: string | null
}

/** What VoiceOver says of a box. "Blocked by" is left out: what it waits for says the same. */
export function boxSaid(row: LinkedRow, { box, steps, isInCircle, team }: AboutBox, known: Known, today: string): string {
  return [
    rowSaid({ ...row, flags: row.flags.filter((flag) => flagKind(flag) !== 'blocked') }, known, today),
    team !== null && `team ${team}`,
    box.isHidden && 'not in this view',
    box.step !== null && `step ${String(box.step)} of ${String(steps)} of the longest chain`,
    isInCircle && 'waits in a circle',
    box.blockedByCircle && 'blocked by circle',
    box.canBegin && 'can begin',
    box.waits.length > 0 && `waits for ${few(box.waits)}`,
    box.holds.length > 0 && `holds up ${few(box.holds)}`,
  ].filter(Boolean).join(', ')
}

/** What a line means. */
export function tieSaid({ from, to }: Tie): string {
  return `${to} waits for ${from}`
}

/** The same before the line is let go. */
export function willWait({ from, to }: Tie): string {
  return `${to} will wait for ${from}.`
}

/** After it was taken away. */
export function tieGoneSaid({ from, to }: Tie): string {
  return `${to} doesn’t wait for ${from} any more.`
}

export function circleSaid(circle: readonly string[]): string {
  if (circle.length === 1) return `${circle[0] ?? ''} waits for itself, so it can’t begin. Take that line away.`
  return `${few(circle)} wait for each other in a circle, so none of them can begin. Take one line away.`
}
