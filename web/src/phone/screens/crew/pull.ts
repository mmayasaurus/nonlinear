import { checkWords, commentWords } from '../../../screens/crew/pull-words.ts'
import type { PullSaid } from '../../../screens/crew/types.ts'
import type { Color } from '../../../theme/palettes.ts'
import type { PullMark } from '../../../wire/PullMark.ts'

/** The one thing that a line has room for. The page of whoever has it says all of it. */
export function pullSaid({ state }: PullMark, said: PullSaid | undefined): { words: string; loud?: Color } {
  const isOver = state === 'merged' || state === 'closed'
  const most = isOver || !said ? undefined : (said.checks && checkWords(said.checks, true)) ?? commentWords(said.comments ?? 0)
  return most ?? { words: state }
}
