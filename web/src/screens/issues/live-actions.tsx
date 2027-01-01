import { useState } from 'react'
import { useBasics, useStore } from '../../store/hooks.tsx'
import { hadOf } from '../../store/ops.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { copyLater } from '../copying.ts'
import { counted } from '../said/said.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { MovingTeam } from '../team/moving.tsx'
import { rowsFor } from './rows.ts'

const which = (ids: readonly string[]) => ids.length === 1 ? (ids[0] ?? '') : counted(ids.length, 'issue')

export function useIssueCopies() {
  const store = useStore()
  return {
    onCopy: (ids: readonly string[]) => {
      const text = Promise.all(ids.map((id) => store.call({ window: { as_text: { id } } }))).then((each) => each.join('\n\n---\n\n'))
      copyLater(which(ids), text)
    },
    onCopyBrief: (id: string) => { copyLater(`${id} brief`, store.call({ brief: { id, part: null } })) },
    onCopyBranch: (id: string) => {
      copyLater('Branch name', store.call({ view: { id } }).then(({ branch_name: name }) => name))
    },
  }
}

/** The bar for several and the menu on a line use the same issues, including older ones. */
export function useIssueActions(rows: readonly IssueRow[]) {
  const store = useStore()
  const undoing = useUndoing()
  const { teams } = useBasics()
  const [moving, setMoving] = useState<readonly string[]>([])
  const toMove = rowsFor(rows, moving)
  if (!toMove) setMoving([])
  const onTrash = (ids: string[]) => {
    // With whoever the question named. If somebody else has one of them by now, nothing goes.
    const has = new Map(rows.map(({ id, claim }) => [id, hadOf(claim)]))
    const trash = ids.map((id) => ({ kind: 'issue' as const, id, held_by: has.get(id) ?? null }))
    undoing.sent(store.send({ owner: { trash } }, (events) => {
      undoing.changed(`Moved ${which(ids)} to Trash.`, events ?? [], ids)
    }).answer)
  }
  return {
    actions: { ...useIssueCopies(), onTrash, onMove: teams.length > 1 ? setMoving : undefined },
    moving: toMove && toMove.length > 0 && <MovingTeam rows={toMove} onClose={() => { setMoving([]) }} />,
  }
}
