import { useEffect, useMemo, useState } from 'react'
import { toast } from '../../parts/toast.tsx'
import { useBasics, useNotNow, useRows, useStore } from '../../store/hooks.tsx'
import { hadOf } from '../../store/ops.ts'
import type { Edit } from '../../wire/Edit.ts'
import type { IssueRow } from '../../wire/IssueRow.ts'
import { EndClaimQuestion } from '../issue/end-claim.tsx'
import { ChangeMenu } from '../issues/change-menu.tsx'
import { ClaimQuestion } from '../issues/claim-question.tsx'
import type { Changing } from '../issues/rows.ts'
import { TrashQuestion } from '../issues/trash-question.tsx'
import type { Known } from '../issues/view.ts'
import { counted } from '../said/said.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { MovingTeam } from '../team/moving.tsx'
import { anchorFor } from './about.ts'

/** What was chosen in the command menu and still needs a choice or a yes. */
export interface Do {
  /** Another one each time, also if the same is chosen again. */
  nth: number
  what: Changing | 'trash' | 'end-claim' | 'move'
  /** As they were when it was chosen: whoever has one of them stands in the question. */
  rows: readonly IssueRow[]
}

interface DoingProps extends Omit<Do, 'nth'> {
  onEdit: (edits: Edit[]) => void
  onEnd: () => void
}

/** The menu or the question that comes after the command menu, with the same words as on the
    list of issues and on the page of one. It hangs on the issue if that is on the screen. */
export function Doing({ what, rows: chosen, onEdit, onEnd }: DoingProps) {
  const basics = useBasics()
  const all = useRows()
  const off = useNotNow()
  const anchor = useMemo(() => anchorFor(chosen.map(({ id }) => id)), [chosen])
  const isReady = useVeilIsGone()
  // As they are now. One that is gone meanwhile isn't asked about any more. The window doesn't have
  // by itself what was finished long ago: that is as it was when the menu opened.
  const rows = chosen.flatMap((one) => all.find(({ id }) => id === one.id) ?? (one.finished_at === null ? [] : [one]))
  const isOver = rows.length < chosen.length
  useEffect(() => {
    if (isOver) onEnd()
  }, [isOver, onEnd])
  if (!isReady || isOver) return null
  if (what === 'move') return <MovingTeam rows={rows} onClose={onEnd} />
  if (what === 'trash') return <Trash {...{ rows, anchor, onEnd, off }} />
  if (what === 'end-claim') return <EndClaim {...{ was: chosen[0], row: rows[0], anchor, onEnd, off }} />
  return (
    <ClaimQuestion rows={rows} shown={rows} known={basics} onEdit={onEdit} returnTo={anchor.line} off={off}>
      <Choice {...{ what, rows, anchor, off }} known={basics} />
    </ClaimQuestion>
  )
}

type Anchor = ReturnType<typeof anchorFor>

/** The command menu holds the focus until it has left the page, and gives it back a picture later.
    What opens before that would lose it again at once, and wouldn't know where it came from. */
function useVeilIsGone(): boolean {
  const [isGone, setIsGone] = useState(false)
  useEffect(() => {
    if (isGone) return
    let left = 3
    let frame = requestAnimationFrame(function look() {
      if (document.querySelector('.veil') === null) left -= 1
      if (left === 0 || (left < 3 && document.activeElement !== document.body)) setIsGone(true)
      else frame = requestAnimationFrame(look)
    })
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [isGone])
  return isGone
}

/** It stays when its menu has closed: a choice that ends a claim is asked about after that. */
function Choice({ what, rows, known, anchor, off }: { what: Changing; rows: readonly IssueRow[]; known: Known; anchor: Anchor; off: string | undefined }) {
  const [isOpen, setIsOpen] = useState(true)
  return <ChangeMenu {...{ what, rows, known, off, anchor, isOpen }} returnTo={anchor.line} onOpenChange={setIsOpen} />
}

function Trash({ rows, anchor, onEnd, off }: { rows: readonly IssueRow[]; anchor: Anchor; onEnd: () => void; off: string | undefined }) {
  const store = useStore()
  const known = useBasics()
  const undoing = useUndoing()
  const ids = rows.map(({ id }) => id)
  return (
    <TrashQuestion
      {...{ rows, known, anchor, off }}
      isOpen
      onClose={onEnd}
      returnTo={anchor.line}
      onYes={() => {
        // With whoever the question named: if somebody else has one of them by now, nothing goes.
        const answer = store.call({ owner: { trash: rows.map(({ id, claim }) => ({ kind: 'issue', id, held_by: hadOf(claim) })) } })
        undoing.sent(answer)
        answer.then(
          (events) => { undoing.changed(ids.length === 1 ? `${ids[0] ?? ''} is in the trash.` : `${counted(ids.length, 'issue')} are in the trash.`, events, ids) },
          () => {
            // The window says that it isn't saved, and why.
          },
        )
      }}
    />
  )
}

function EndClaim({ was, row, anchor, onEnd, off }: { was: IssueRow | undefined; row: IssueRow | undefined; anchor: Anchor; onEnd: () => void; off: string | undefined }) {
  const store = useStore()
  const { teams } = useBasics()
  const claim = was?.claim
  // It was asked about this one claim. If somebody else has the issue by now, a yes would end theirs.
  const isStill = claim != null && row?.claim?.crew === claim.crew && row.claim.since === claim.since
  useEffect(() => {
    if (isStill) return
    if (claim) toast({ text: `${claim.crew} doesn’t have ${was.id} any more, so nothing was changed.` })
    onEnd()
  }, [isStill, claim, was, onEnd])
  if (!isStill) return null
  const { id, title, team, status, status_kind: statusKind } = row
  const { crew, kind } = claim
  const statuses = teams.find(({ prefix }) => prefix === team)?.statuses ?? []
  return (
    <EndClaimQuestion
      ending={{ crew, kind, status: statuses.find((one) => one.id === status)?.name ?? 'its status', statusKind }}
      {...{ statuses, anchor, off }}
      about={`${id}, ${title}`}
      isOpen
      onClose={onEnd}
      returnTo={anchor.line}
      onYes={() => {
        store.call({ owner: { end_claim: { id, move_to: null, had: hadOf(claim) } } }).then(
          () => { toast({ text: `${crew}’s claim on ${id} has ended.` }) },
          () => {
            // The window says that it isn't saved, and why.
          },
        )
      }}
    />
  )
}
