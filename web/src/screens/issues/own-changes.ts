import { useEffect, useRef, type RefObject } from 'react'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { isAllAsSent, isOnlyAsSent } from './edits.ts'

/** For so long, in milliseconds, what was sent from here counts as one’s own when it comes. */
const OWN = 1_000

/** Whose doing a change of an issue was, for the `isOwn` of `useLines` and `useChosen`: what was
    sent from here comes back as a new row, and so does what an agent did. What was sent and
    never came doesn't make a later change one's own. `Issues` has the same inside of it. */
export function useOwnChanges(rows: readonly IssueRow[]) {
  /** What was sent from here for each issue, and when, and what the issue was like before the
      first of it. Until the rows say so too. And what was put in the trash, and when. */
  const mine = useRef({ sent: new Map<string, { before: IssueRow; edits: { edit: Edit; at: number }[] }>(), trashed: new Map<string, number>() })
  useEffect(() => {
    const { sent, trashed } = mine.current
    for (const [id, { edits }] of sent) {
      const row = rows.find((one) => one.id === id)
      // It is gone, or all of it has come. What an agent does to it after that is the agent's.
      if (!row || isAllAsSent(row, edits.map(({ edit }) => edit))) sent.delete(id)
    }
    for (const id of trashed.keys()) if (!rows.some((row) => row.id === id)) trashed.delete(id)
  }, [rows])
  return {
    /** To call with the rows as they are now. */
    isOwnChange: (id: string): boolean => {
      const isLately = (at: number | undefined) => at !== undefined && Date.now() - at <= OWN
      const row = rows.find((one) => one.id === id)
      if (!row) return isLately(mine.current.trashed.get(id))
      const its = mine.current.sent.get(id)
      const lately = its?.edits.filter(({ at }) => isLately(at)).map(({ edit }) => edit) ?? []
      return its !== undefined && isOnlyAsSent(its.before, row, lately)
    },
    noteSent: (edits: readonly Edit[]) => {
      const { sent } = mine.current
      for (const edit of edits) {
        const id = 'issue' in edit.what ? edit.what.issue : undefined
        const before = rows.find((row) => row.id === id)
        if (id === undefined || !before) continue
        // What was sent longer ago and never came doesn't count any more, so this begins anew.
        const was = sent.get(id)
        const its = was?.edits.some(({ at }) => Date.now() - at <= OWN) ? was : { before, edits: [] }
        its.edits.push({ edit, at: Date.now() })
        sent.set(id, its)
      }
    },
    noteTrashed: useNoteTrashed(mine),
  }
}

export function useNoteTrashed(mine: RefObject<{ trashed: Map<string, number> }>) {
  return (ids: readonly string[]) => {
    for (const id of ids) mine.current.trashed.set(id, Date.now())
  }
}
