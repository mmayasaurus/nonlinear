import { useRef, useState } from 'react'
import { offToWrite } from '../../parts/away.ts'
import { Field } from '../../parts/field.tsx'
import { NotSavedYet } from './not-saved-yet.tsx'
import type { Writing } from './store.ts'
import '../project/project.css'

interface SavedTextProps {
  label: string
  writing: Writing
  /** Why it can't be empty. Without it, it can. */
  must?: string
  placeholder?: string
  width?: number
  off: string | undefined
  /** Something of the same thing is on its way. */
  isSaving: boolean
}

/** A text that is saved when its field is left, or with Enter. Until the server has it, it is
    a draft. One that was left half written says so, with the way to save it. While Nonlinear
    doesn't answer it is saved as soon as that is back. */
export function SavedText({ label, writing, must, placeholder, width, off, isSaving }: SavedTextProps) {
  const [isIn, setIn] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  // Only saving waits while Nonlinear is away: it goes by itself then.
  const offHere = offToWrite(off)
  const isMissing = must !== undefined && writing.value.trim() === ''
  return (
    <div
      className="project-set-text"
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return
        event.preventDefault()
        if (!isMissing && offHere === undefined) writing.saveShown()
      }}
    >
      <Field
        label={label}
        hideLabel
        look="medium"
        inputRef={field}
        {...(placeholder !== undefined && { placeholder })}
        {...(width !== undefined && { width })}
        value={writing.value}
        off={off}
        error={isMissing ? must : undefined}
        onChange={writing.onChange}
        onFocus={() => {
          setIn(true)
        }}
        onBlur={() => {
          setIn(false)
          if (!isMissing && offHere === undefined) writing.saveTyped()
        }}
      />
      {!isMissing && <NotSavedYet {...{ writing, off, isIn, isSaving, field }} />}
    </div>
  )
}
