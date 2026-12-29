import { useState } from 'react'
import type { ReturnTo } from '../../parts/hanging.ts'
import { useAnswer, useBasics, useNotNow, useSend } from '../../store/hooks.tsx'
import type { BeforeTrash } from '../../wire/BeforeTrash.ts'
import type { TrashId } from '../../wire/TrashId.ts'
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
  // Any issue can come into it or be claimed in it while the question is open.
  const { answer, problem } = useAnswer({ window: { before_trash: what } }, { anyIssue: true, parts: ['projects', 'teams', 'labels', 'brain', 'crew'] })
  const { send, isSaving, refused } = useSend(undoing.sent)
  // Once it is there the server has no such thing any more. The question stands as it was until
  // the yes is here.
  const isStill = useStillSays('')
  const [last, setLast] = useState<BeforeTrash>()
  if (answer && answer !== last) setLast(answer)
  return (
    <IntoTrash
      {...{ name, problem, crew, returnTo, onClose, isSaving, refused, off }}
      before={answer ?? (isSaving ? last : undefined)}
      hrefOf={(issue) => (hasPage ? addressOf('/issue/:issue', { issue }) : undefined)}
      onYes={() => {
        send({ owner: { trash: [what] } }, (events) => {
          onGone?.()
          if (isStill()) onClose()
          undoing.changed(`${name} is in the trash.`, events ?? [], [])
        })
      }}
    />
  )
}
