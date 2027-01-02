import { useState } from 'react'
import type { ReturnTo } from '../../parts/hanging.ts'
import { useAnswer, useBasics, useNotNow, useSend } from '../../store/hooks.tsx'
import type { BeforeTrash } from '../../wire/BeforeTrash.ts'
import type { TrashId } from '../../wire/TrashId.ts'
import { useChangedClaims } from '../issues/trash-question.tsx'
import { useStillSays } from '../panes/still-says.ts'
import { useIsBuilt } from '../shell/around.ts'
import { addressOf } from '../shell/screen.ts'
import { useUndoing } from '../shell/undoing.tsx'
import { IntoTrash } from './into-trash.tsx'

interface PuttingProps {
  what: TrashId
  name: string
  onClose: () => void
  /** Where the focus goes if what opened this has gone by then. */
  returnTo?: ReturnTo
  /** Once it is there. Also if whoever asked has gone to another screen by then. */
  onGone?: () => void
}

/** Asks before a project, a team or a label goes into the trash, and puts it there. Put it on
    the page only while it is open. */
export function PuttingInTrash({ what, name, onClose, onGone, returnTo }: PuttingProps) {
  const { crew } = useBasics()
  const off = useNotNow()
  const undoing = useUndoing()
  const hasPage = useIsBuilt()('/issue/:issue')
  const { send, isSaving, refused } = useSend(undoing.sent)
  // Any issue can come into it or be claimed in it while the question is open. Once it is there the
  // server has no such thing any more: from the yes on nothing is asked, and it stands as it was.
  const { answer, problem } = useAnswer(isSaving ? undefined : { window: { before_trash: what } }, { anyIssue: true, parts: ['projects', 'teams', 'labels', 'brain', 'crew'] })
  const isStill = useStillSays('')
  const [last, setLast] = useState<BeforeTrash>()
  if (answer && answer !== last) setLast(answer)
  const before = answer ?? last
  const changed = useChangedClaims(JSON.stringify(before?.held.map(({ id, crew, since }) => [id, crew, since]) ?? []),
    !isSaving && (before?.kind === 'project' || before?.kind === 'team'), onClose)
  return (
    <IntoTrash
      {...{ name, problem, crew, returnTo, onClose, isSaving, refused, off }}
      before={answer ?? (isSaving ? last : undefined)}
      hrefOf={(issue) => (hasPage ? addressOf('/issue/:issue', { issue }) : undefined)}
      onYes={() => {
        if (!answer || changed) return
        const had = Object.fromEntries(answer.held.map(({ id, crew, since }) => [id, { crew, since }]))
        send({ owner: { trash: [answer.held.length ? { ...what, had } : what] } }, (events) => {
          onGone?.()
          if (isStill()) onClose()
          undoing.changed(`Moved ${name} to Trash.`, events ?? [], [])
        })
      }}
    />
  )
}
