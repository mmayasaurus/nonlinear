import { useRef, useState } from 'react'
import { Field } from '../../parts/field.tsx'
import type { FocusEditor } from '../../parts/page/page-text.tsx'
import { PageField } from '../../parts/page/page-field.tsx'
import { NotSavedYet } from './not-saved-yet.tsx'
import type { Writing } from './store.ts'
import '../project/project.css'

interface SavedTextProps {
  label: string
  /** It can have several lines: this many at first. Then Enter makes a new one, and ⌘Enter saves. */
  lines?: number
  writing: Writing
  /** Why it can't be empty. Without it, it can. */
  must?: string
  placeholder?: string
  width?: number
  /** It was opened to write in it. */
  formatted?: boolean
  autoFocus?: boolean
  off: string | undefined
  /** Something of the same thing is on its way. */
  isSaving: boolean
}

/** A text that is saved when its field is left, or with Enter. Until the server has it, it is
    a draft. One that was left half written says so, with the way to save it. While Nonlinear
    doesn't answer nothing is sent, and it stays a draft. */
export function SavedText({ label, lines, writing, must, placeholder, width, formatted, autoFocus = false, off, isSaving }: SavedTextProps) {
  const Input = formatted ? PageField : Field
  const [isIn, setIn] = useState(false)
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null)
  const focusRef = useRef<FocusEditor>(null)
  const isMissing = must !== undefined && writing.value.trim() === ''
  const onFocus = () => { setIn(true) }
  const onBlur = () => {
    setIn(false)
    if (!isMissing && off === undefined) writing.saveTyped()
  }
  return (
    <div
      className="project-set-text"
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || (lines !== undefined && !event.metaKey)) return
        event.preventDefault()
        if (!isMissing && off === undefined) writing.saveShown()
      }}
    >
      <Input
        label={label}
        hideLabel
        look="medium"
        inputRef={field}
        {...(lines !== undefined && { lines })}
        {...(placeholder !== undefined && { placeholder })}
        {...(width !== undefined && { width })}
        autoFocus={autoFocus}
        value={writing.value}
        off={off}
        error={isMissing ? must : undefined}
        onChange={writing.onChange}
        {...(formatted ? { focusRef, onCome: onFocus, onLeave: onBlur } : { onFocus, onBlur })}
      />
      {!isMissing && <NotSavedYet {...{ writing, off, isIn, isSaving, field, focusRef }} />}
    </div>
  )
}
