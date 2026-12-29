import { toast } from '../../parts/toast.tsx'
import { useBasics, useNotNow, useRows, useSend } from '../../store/hooks.tsx'
import type { IssueRow } from '../../wire/IssueRow.ts'
import type { TeamView } from '../../wire/TeamView.ts'
import { hadOf } from '../../store/ops.ts'
import { useGo } from '../shell/router.tsx'
import { addressOf } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { MoveTeam, movedInWords } from './move-team.tsx'

/** Moves these issues to another team, for whatever screen shows them. `rows`: as they are now,
    so that the server hears whose claims were shown. Put it there only while it is open. */
export function MovingTeam({ rows, onClose }: { rows: readonly IssueRow[]; onClose: () => void }) {
  const basics = useBasics()
  const all = useRows()
  const go = useGo()
  const off = useNotNow()
  const undoing = useUndoing()
  const { send, isSaving, refused, forget } = useSend(undoing.sent)
  const close = () => {
    forget()
    onClose()
  }
  const move = ({ prefix, name }: TeamView) => {
    const had = Object.fromEntries(rows.flatMap(({ id, claim }) => {
      const its = hadOf(claim)
      return its ? [[id, its]] : []
    }))
    send({ owner: { move_to_team: { ids: rows.map(({ id }) => id), team: prefix, had } } }, (moved) => {
      onClose()
      if (!moved) return
      undoing.noted(moved.events, moved.issues.map(({ to }) => to))
      const [first, second] = moved.issues
      toast({
        ...movedInWords(moved, name),
        ...(first && !second && { action: { name: 'Open it', onPress: () => { go.to(addressOf('/issue/:issue', { issue: first.to })) } } }),
      })
    })
  }
  return (
    <MoveTeam
      rows={rows}
      known={basics}
      openIn={(prefix) => all.filter(({ team, finished_at }) => team === prefix && finished_at === null).length}
      onClose={close}
      onMove={move}
      {...{ isSaving, refused, off }}
    />
  )
}
