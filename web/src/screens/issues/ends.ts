import { statusNumber, statusSeen } from '../../store/ops.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { finishes } from './flags.ts'
import type { Known } from './view.ts'

/** Whether an agent loses an issue when somebody moves it from a status of one kind to one
    of another. The same as `end_by_a_move` in crates/core/src/claims.rs: it is asked before
    that happens. From In progress to In review it keeps it. */
export function endsClaim(from: string, to: string): boolean {
  if (from !== to && (from === 'needs_check' || to === 'needs_check')) return true
  return finishes(to) || ['triage', 'backlog', 'todo'].includes(to)
}

export interface Ending {
  row: IssueRow
  crew: string
  /** Where it would go. */
  to: { name: string; kind: string }
}

/** The question may have been asked again since the first press. */
export function confirmed(edits: readonly Edit[], ends: readonly Ending[]): Edit[] {
  const shown = new Map(ends.map(({ row }) => [row.id, row]))
  return edits.map((edit) => {
    const row = 'issue' in edit.what && shown.get(edit.what.issue)
    if (!row) return edit
    // The question confirms the claim alone. Keep the status from before it opened.
    const changes = edit.changes.map((one) => {
      const status = statusNumber(one.from)
      return one.field === 'status' && typeof status === 'number' ? { ...one, from: statusSeen(status, row.claim) } : one
    })
    return { ...edit, changes }
  })
}

/** The claims that would end with these edits. */
export function endings(rows: readonly IssueRow[], edits: readonly Edit[], { teams }: Known): Ending[] {
  const statuses = new Map(teams.flatMap((team) => team.statuses).map((status) => [status.id, status]))
  const byId = new Map(rows.map((row) => [row.id, row]))
  return edits.flatMap(({ what, changes }) => {
    const row = 'issue' in what ? byId.get(what.issue) : undefined
    const to = statuses.get(Number(changes.find(({ field }) => field === 'status')?.to))
    if (!row?.claim || !to || !endsClaim(row.status_kind, to.kind)) return []
    return [{ row, crew: row.claim.crew, to }]
  })
}
