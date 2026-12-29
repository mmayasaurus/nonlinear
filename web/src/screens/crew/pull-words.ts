import type { IconName } from '../../icons/icons.ts'
import type { Color } from '../../theme/palettes.ts'
import type { PullSaid } from './types.ts'

// What GitHub says about a pull request, in the same words on the Mac and on the phone.

export interface PullWords {
  icon: IconName
  words: string
  /** Only for what needs a look. */
  loud?: Color
}

/** `isShort`: for a line that has room for one thing only. */
export function checkWords({ passed, failed, running }: NonNullable<PullSaid['checks']>, isShort = false): PullWords | undefined {
  const all = passed + failed + running
  if (all === 0) return undefined
  if (failed > 0) return { icon: 'close', words: `${String(failed)} of ${String(all)} checks failed`, loud: 'stuck' }
  if (isShort && passed === all) return { icon: 'check', words: 'every check passed' }
  const still = isShort || running === 0 ? '' : `, ${String(running)} ${running === 1 ? 'is' : 'are'} running`
  return { icon: 'check', words: `${String(passed)} of ${String(all)} checks passed${still}` }
}

export function commentWords(count: number): PullWords | undefined {
  return count === 0 ? undefined : { icon: 'comment', words: `${String(count)} ${count === 1 ? 'comment' : 'comments'} to answer`, loud: 'prog' }
}
