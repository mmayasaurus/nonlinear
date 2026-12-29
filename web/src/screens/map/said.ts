import { few } from '../../parts/listed.ts'
import { flagKind } from '../../icons/marks.tsx'
import type { Known } from '../issues/view.ts'
import { rowSaid } from '../issues/words.tsx'
import type { Chain, Measure } from './chain.ts'
import type { LinkedRow, Tie } from './links.ts'
import type { Outline } from './outline.ts'

// What the map says in words. It isn't only for eyes, so everything that a line or a color shows
// is said here too.

const counted = (count: number, one: string) => `${String(count)} ${one}${count === 1 ? '' : 's'}`

/** "Longest chain, 5 steps" */
export function chainHead({ length }: Chain, measure: Measure): string {
  return `Longest chain, ${counted(length, measure === 'days' ? 'day' : 'step')}`
}

/** With what it begins, and what hangs on that. */
export function chainNote({ chain, follow }: Outline, first: LinkedRow | undefined): string {
  if (!first) return ''
  const isStuck = first.flags.includes('stuck')
  const others = `${String(follow)} other ${follow === 1 ? 'issue' : 'issues'} can follow.`
  const begins = isStuck
    ? `It begins with ${first.id}, and that one is stuck. Once it moves, ${others}`
    : `It begins with ${first.id}. Once it is finished, ${others}`
  if (chain.undated === 0) return begins
  const no = chain.undated === 1 ? '1 of its issues has no start or no due date, so it' : `${String(chain.undated)} of its issues have no start or no due date, so each`
  return `${begins} ${no} counts as 1 day.`
}

/** What isn't drawn, because no line leads there. */
export function aloneSaid(count: number): string {
  if (count === 0) return ''
  return count === 1 ? '1 more issue waits for nothing, and nothing waits for it.' : `${String(count)} more issues wait for nothing, and nothing waits for them.`
}

/** What VoiceOver says of a box. "Blocked by" is left out: what it waits for says the same. */
export function boxSaid(row: LinkedRow, { boxes, ties, chain }: Outline, known: Known, today: string): string {
  const box = boxes.find(({ id }) => id === row.id)
  const [waits, holds] = [ties.filter(({ to }) => to === row.id).map(({ from }) => from), ties.filter(({ from }) => from === row.id).map(({ to }) => to)]
  return [
    rowSaid({ ...row, flags: row.flags.filter((flag) => flagKind(flag) !== 'blocked') }, known, today),
    box?.isHidden && 'not in this view',
    box?.step != null && `step ${String(box.step)} of ${String(chain.ids.length)} of the longest chain`,
    waits.length > 0 && `waits for ${few(waits)}`,
    holds.length > 0 && `holds up ${few(holds)}`,
  ].filter(Boolean).join(', ')
}

/** What a line means: also before it is let go. */
export function tieSaid({ from, to }: Tie): string {
  return `${to} waits for ${from}`
}

export function circleSaid(circle: readonly string[]): string {
  if (circle.length === 1) return `${circle[0] ?? ''} waits for itself, so it can’t begin. Take that line away.`
  return `${few(circle)} wait for each other in a circle, so none of them can begin. Take one line away.`
}
