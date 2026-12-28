import type { RefObject } from 'react'
import { Button } from '../../parts/button.tsx'
import type { Writing } from './store.ts'
import { offForFields, waitsHere } from './while-away.ts'
import '../project/project.css'

interface NotSavedYetProps {
  writing: Writing
  off: string | undefined
  /** Somebody is in the field. */
  isIn: boolean
  /** It is on its way. */
  isSaving: boolean
  /** The field. It has the focus once the button for it has gone. */
  field: RefObject<HTMLInputElement | null>
}

/** Beside a field that saves itself once it is left: what somebody wrote there isn't saved, and
    what to do about it. */
export function NotSavedYet({ writing, off, isIn, isSaving, field }: NotSavedYetProps) {
  if (!writing.isWritten) return null
  const isAway = off !== undefined && offForFields(off) === undefined
  if (isAway) return <p className="project-set-unsaved">{waitsHere}</p>
  if (isIn || isSaving) return null
  return (
    <p className="project-set-unsaved">
      This isn’t saved yet.
      <Button
        look="text"
        size="small"
        off={off}
        onPress={() => {
          writing.saveShown()
          field.current?.focus()
        }}
      >
        Save it
      </Button>
    </p>
  )
}
