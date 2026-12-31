import { useRef, useState } from 'react'
import { offToWrite } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Markdown } from '../../parts/markdown.tsx'
import { SavedText } from '../panes/saved-text.tsx'
import type { Writing } from '../panes/store.ts'

interface GoalProps {
  goal: string
  /** It came from outside, and so the words keep their mark. */
  outside: boolean
  writing: Writing
  isSaving: boolean
  off: string | undefined
}

/** What a project is for, written where it stands. It is saved once its field is left, and is a draft until then. */
export function Goal({ goal, outside, ...rest }: GoalProps) {
  const { writing, off } = rest
  const [isOpen, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  // What was begun on another day, or refused, is still there to go on with.
  if (isOpen || writing.isWritten) return <Written {...rest} isOpen={isOpen} onClose={() => { setOpen(false) }} returnTo={() => button.current} />
  const isEmpty = goal.trim() === ''
  return (
    <div className="overview-goal">
      {!isEmpty && <Markdown text={goal} outside={outside} />}
      <Button ref={button} look="quiet" size={isEmpty ? 'medium' : 'small'} icon="write" label={isEmpty ? undefined : 'Edit what this project is for'} off={offToWrite(off)} onPress={() => { setOpen(true) }}>
        {isEmpty ? 'Describe what this project is for' : 'Edit'}
      </Button>
    </div>
  )
}

function Written({ writing, isSaving, isOpen, off, onClose, returnTo }: Omit<GoalProps, 'goal' | 'outside'> & { isOpen: boolean; onClose: () => void; returnTo: ReturnTo }) {
  const isOurs = useRef(false)
  const box = useGoesAway<HTMLDivElement>(returnTo, () => isOurs.current)
  return (
    <div
      ref={box}
      className="overview-goal"
      onKeyDown={(event) => {
        // ⌘Enter is saved by the field itself.
        isOurs.current = event.key === 'Escape' || (event.key === 'Enter' && event.metaKey)
        if (!isOurs.current) return
        event.preventDefault()
        if (event.key === 'Escape' && off === undefined) writing.saveTyped()
        onClose()
      }}
      onBlur={({ currentTarget, relatedTarget }) => {
        // Going to another program isn't leaving the field.
        if (!currentTarget.contains(relatedTarget) && !currentTarget.contains(document.activeElement)) onClose()
      }}
    >
      <SavedText label="What this project is for" lines={2} placeholder="What is this project for, and when is it done?" autoFocus={isOpen} writing={writing} off={off} isSaving={isSaving} />
    </div>
  )
}
