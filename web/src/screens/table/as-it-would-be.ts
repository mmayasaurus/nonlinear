import { rowWith } from '../../store/shown.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { Known } from '../issues/view.ts'
import { ownWith, type OwnValues } from './own.ts'

/** An issue as it would be with a change that nobody has said yes to: its cell shows that while
    it is asked about. */
export function asItWouldBe(row: IssueRow, edits: readonly Edit[], known: Known): IssueRow {
  const its = edits.filter(({ what }) => 'issue' in what && what.issue === row.id)
  if (its.length === 0) return row
  const now = rowWith(row, { edit: its }, new Map(), known, row.updated_at)
  const { fields } = row as { fields?: OwnValues }
  const hasOwn = its.some(({ changes }) => changes.some(({ field }) => (field as string) === 'own'))
  return { ...now, ...((fields || hasOwn) && { fields: ownWith(fields ?? {}, its) }) }
}
