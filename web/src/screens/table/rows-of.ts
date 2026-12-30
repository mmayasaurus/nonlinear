import type { IssueRow } from '../../wire/IssueRow.ts'
import type { ShownColumn } from './columns.ts'

/** The issues that a change in a cell is for: all that are chosen, if its issue is one of them.
    A title is only ever that of one. */
export function rowsOf(id: string, chosen: ReadonlySet<string>, rows: readonly IssueRow[], { change }: Pick<ShownColumn, 'change'>): IssueRow[] {
  const isForAll = chosen.has(id) && !(change && 'isOfOne' in change)
  return rows.filter((row) => (isForAll ? chosen.has(row.id) : row.id === id))
}
