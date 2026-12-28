import type { Color } from '../../../theme/palettes.ts'
import type { PullSaid } from '../../../screens/crew/types.ts'
import type { PullMark } from '../../../wire/PullMark.ts'

export interface PullWords {
  says: string
  color: Color
}

/** What GitHub's checks say about a pull request, and what waits for an answer there. */
export function checksSaid({ checks }: PullSaid): PullWords | null {
  if (!checks) return null
  const { passed, failed, running } = checks
  const all = passed + failed + running
  if (all === 0) return null
  if (failed > 0) return { says: `${String(failed)} of ${String(all)} checks failed`, color: 'stuck' }
  if (passed === all) return { says: 'every check passed', color: 'mut' }
  return { says: `${String(passed)} of ${String(all)} checks passed`, color: 'mut' }
}

export function commentsSaid({ comments = 0 }: PullSaid): PullWords | null {
  return comments === 0 ? null : { says: `${String(comments)} ${comments === 1 ? 'comment' : 'comments'} to answer`, color: 'prog' }
}

const states: Record<PullMark['state'], string> = { draft: 'draft', open: 'open', merged: 'merged', closed: 'closed' }

/** The one thing that a line has room for. The page of whoever has it says all of it. */
export function pullSaid(pull: PullMark, said: PullSaid | undefined): PullWords {
  const state: PullWords = { says: states[pull.state], color: 'mut' }
  if (!said || pull.state === 'merged' || pull.state === 'closed') return state
  return checksSaid(said) ?? commentsSaid(said) ?? state
}
