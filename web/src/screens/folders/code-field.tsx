import { useDeferredValue, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { TextArea } from 'react-aria-components/TextArea'
import { TextField } from 'react-aria-components/TextField'
import { useOff } from '../../parts/off.tsx'
import { writtenLines } from './written-lines.ts'

interface CodeFieldProps {
  /** What the file is called, for VoiceOver. */
  name: string
  /** What is in the file. */
  file: string
  text: string
  onText: (text: string) => void
  fieldRef: RefObject<HTMLTextAreaElement | null>
  off?: string | undefined
}

const HIGH = 21

/** A file as text, to be written in: with the number of each line, a bar at those that aren't in the
    file yet, and a ground under the one that somebody is at. Lines aren't broken, because in code a
    break means something. The colors of code come with the editor of stage 11, which goes in here. */
export function CodeField({ name, file, text, onText, fieldRef, off }: CodeFieldProps) {
  const beside = useRef<HTMLDivElement>(null)
  const { isOff, whileOff, describedBy, why } = useOff(off)
  const [at, setAt] = useState<number | null>(null)
  const later = useDeferredValue(text)
  const written = useMemo(() => writtenLines(file, later), [file, later])
  const count = useMemo(() => later.split('\n').length, [later])
  const numbers = useMemo(() => Array.from({ length: count }, (_, i) => i + 1).join('\n'), [count])
  const look = () => {
    const { current: field } = fieldRef
    if (!field) return
    setAt(document.activeElement === field ? field.value.slice(0, field.selectionStart).split('\n').length - 1 : null)
  }
  const follow = () => {
    const [field, its] = [fieldRef.current, beside.current]
    if (field && its) its.style.transform = `translateY(${String(-field.scrollTop)}px)`
  }
  useLayoutEffect(follow)
  return (
    <div className="folder-code-field">
      <div ref={beside} className="code-beside" aria-hidden="true">
        {at !== null && <span className="code-at" style={{ top: at * HIGH }} />}
        {written.map(({ from, to }) => <span key={from} className="code-written" style={{ top: from * HIGH, height: (to - from) * HIGH }} />)}
        <pre className="code-numbers">{numbers}</pre>
      </div>
      <TextField
        {...whileOff}
        {...(isOff && { isReadOnly: true, 'aria-describedby': describedBy })}
        aria-label={`${name}, as text`}
        className="code-text"
        value={text}
        onChange={onText}
      >
        <TextArea
          ref={fieldRef}
          wrap="off"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          onScroll={follow}
          onSelect={look}
          onKeyUp={look}
          onFocus={look}
          onBlur={() => { setAt(null) }}
          // Nothing can be written there, and Backspace is "one page back" to WebKit.
          onKeyDown={(event: KeyboardEvent) => {
            if (isOff && event.key === 'Backspace') event.preventDefault()
          }}
        />
      </TextField>
      {why}
    </div>
  )
}
