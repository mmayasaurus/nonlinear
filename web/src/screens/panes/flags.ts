import { flagKind, type FlagKind } from '../../icons/marks.tsx'
import type { Flag } from '../../wire/Flag.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'

export interface FlagToShow {
  kind: FlagKind
  /** Instead of its name: "Blocked by TST-3". */
  words?: string
}

/** The flags of a row in their order. Whether it is overdue changes at midnight, so the window
    works that out by itself, and puts it before the owner's own flag. */
export function flagsToShow({ flags }: Pick<IssueRow, 'flags'>, isOverdue: boolean): FlagToShow[] {
  const all = flags.map((flag): FlagToShow => {
    const words = wordsOf(flag)
    return { kind: flagKind(flag), ...(words !== undefined && { words }) }
  })
  if (!isOverdue) return all
  const own = all.findIndex(({ kind }) => kind === 'flagged')
  return all.toSpliced(own === -1 ? all.length : own, 0, { kind: 'overdue' })
}

function wordsOf(flag: Flag): string | undefined {
  if (typeof flag === 'string') return undefined
  const [words, ids] = 'blocked' in flag ? ['Blocked by', flag.blocked.by] : ['Same files as', flag.same_files.with]
  return `${words} ${ids.length === 1 ? String(ids[0]) : `${String(ids.length)} issues`}`
}
