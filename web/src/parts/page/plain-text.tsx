import { useLayoutEffect, useRef } from 'react'
import { Field } from '../field.tsx'
import './page.css'

interface PlainTextProps {
  text: string
  onText: (text: string) => void
  /** The field was left: what was typed can be saved. */
  onLeave: () => void
  /** What it is the text of, for VoiceOver. */
  name: string
  /** It has the focus as soon as it is there. */
  startsHere?: boolean
  off?: string | undefined
}

/** A page as the text that it is, with every sign of its format: "Show as text". */
export function PlainText({ text, onText, onLeave, name, startsHere = false, off }: PlainTextProps) {
  const field = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    if (!startsHere) return
    // At its beginning: that is what is in sight.
    field.current?.focus({ preventScroll: true })
    field.current?.setSelectionRange(0, 0)
  }, [startsHere])
  return (
    <div className="page-plain">
      <Field label={`${name}, as text`} hideLabel look="bare" lines={8} inputRef={field} value={text} onChange={onText} onBlur={onLeave} off={off} />
    </div>
  )
}
