import type { IssueRow } from '../../wire/IssueRow.ts'

const TWO_WEEKS = 14 * 24 * 60 * 60_000

export interface MineBy {
  /** The owner's name, as it stands in `owners` of a row. */
  you: string
  /** Whether the owner filed it. A row doesn't say who did. */
  isFiled: (issue: string) => boolean
  now: number
  allDone?: boolean
}

/** The issues of the owner. Each one stands only once: in the first group that it belongs to. */
export function groupMine(rows: readonly IssueRow[], { you, isFiled, now, allDone }: MineBy) {
  const groups = { own: [] as IssueRow[], flagged: [] as IssueRow[], filed: [] as IssueRow[], done: [] as IssueRow[] }
  for (const row of rows) {
    const [isOwn, isFlagged, filed] = [row.owners.includes(you), row.flags.includes('flagged'), isFiled(row.id)]
    if (row.finished_at !== null) {
      if (row.status_kind === 'done' && (allDone || row.finished_at > now - TWO_WEEKS) && (isOwn || isFlagged || filed)) groups.done.push(row)
    } else if (isOwn) groups.own.push(row)
    else if (isFlagged) groups.flagged.push(row)
    else if (filed) groups.filed.push(row)
  }
  groups.done.sort((a, b) => (b.finished_at ?? 0) - (a.finished_at ?? 0))
  return groups
}
