import { useState } from 'react'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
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
    a draft. One that was left half written says so, with the way to save it. */
export function SavedText({ label, writing, must, placeholder, width, off, isSaving }: SavedTextProps) {
  const [isIn, setIn] = useState(false)
  const isMissing = must !== undefined && writing.value.trim() === ''
  return (
    <div
      className="project-set-text"
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return
        event.preventDefault()
        if (!isMissing && off === undefined) writing.saveShown()
      }}
    >
      <Field
        label={label}
        hideLabel
        look="medium"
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
          if (!isMissing && off === undefined) writing.saveTyped()
        }}
      />
      {writing.isWritten && !isIn && !isMissing && !isSaving && (
        <p className="project-set-unsaved">
          This isn’t saved yet.
          <Button look="text" size="small" off={off} onPress={writing.saveShown}>Save it</Button>
        </p>
      )}
    </div>
  )
}
