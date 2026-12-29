import { useLayoutEffect, useRef } from 'react'
import { Field } from '../field.tsx'
import './page.css'

interface PlainTextProps {
  text: string
  onText: (text: string) => void
  /** Somebody begins to write. */
  onCome: () => void
  /** The field was left: what was typed can be saved. */
  onLeave: () => void
  /** What it is the text of, for VoiceOver. */
  name: string
  /** It has the focus as soon as it is there, behind so many letters of the text. */
  startsAt?: number
  off?: string | undefined
}

/** A page as the text that it is, with every sign of its format: "Show as text". */
export function PlainText({ text, onText, onCome, onLeave, name, startsAt, off }: PlainTextProps) {
  const field = useRef<HTMLTextAreaElement>(null)
  const starts = useRef(startsAt)
  useLayoutEffect(() => {
    const { current: at } = starts
    if (at === undefined) return
    // At its beginning: that is what is in sight.
    field.current?.focus({ preventScroll: true })
    field.current?.setSelectionRange(at, at)
  }, [])
  return (
    // Around the field, because one that is off has its own idea of what to do then.
    <div className="page-plain" onFocus={onCome} onBlur={onLeave}>
      <Field label={`${name}, as text`} hideLabel look="bare" lines={8} inputRef={field} value={text} onChange={onText} off={off} />
    </div>
  )
}
