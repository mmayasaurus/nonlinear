import type { RefObject } from 'react'
import { whileAway } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import type { Writing } from './store.ts'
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

/** Beside a field that saves itself once it is left: what somebody wrote there isn't saved, with
    the button for it. While Nonlinear is away the field says by itself how that is. */
export function NotSavedYet({ writing, off, isIn, isSaving, field }: NotSavedYetProps) {
  if (!writing.isWritten || isIn || isSaving || whileAway(off) !== undefined) return null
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
