import { flagKind, flagKinds, type FlagKind } from '../../icons/marks.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { finishes } from './finishes.ts'

export { finishes }

/** `today` is like "2026-12-26". The day itself isn't over yet. */
export function isOverdue({ due_on, status_kind }: IssueRow, today: string): boolean {
  return due_on !== null && due_on < today && !finishes(status_kind)
}

/** Why an issue needs a look, in the order in which it is shown everywhere. The server sends
    all but `overdue`: that changes at midnight, when nothing else does. */
export function flagsOf(row: IssueRow, today: string): FlagKind[] {
  if (finishes(row.status_kind)) return []
  const sent = row.flags.map(flagKind)
  if (!isOverdue(row, today)) return sent
  return flagKinds.filter((kind) => kind === 'overdue' || sent.includes(kind))
}
