import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { MayBeOff } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useLeaving } from '../issue/in-place.tsx'
import { NotYet, useWritten, type StepWriting } from '../team/written.tsx'
import { holesSaid, piecesOf } from './words.ts'

/** A text with what is to be filled in marked in it. */
export function WithHoles({ children }: { children: string }) {
  return piecesOf(children).map(({ text, isHole }, i) => (isHole ? <span key={i} className="template-hole"><Words>{text}</Words></span> : <Words key={i}>{text}</Words>))
}

interface InPlaceProps {
  /** What it is, for VoiceOver, and the name of its draft. */
  label: string
  /** What stands there now. */
  text: string
  writing: StepWriting
  /** The line in which the saves of its template wait for each other. */
  inTurn: string
  /** Throws its draft away, and says so with an Undo. */
  onDrop: () => void
  /** It has one line, and can't be empty. */
  isLine?: boolean
  /** What it says while nothing stands there. */
  none: string
  hint: string
  /** Why the server said no to it the last time. */
  problem: string | undefined
  isSending: boolean
  off: string | undefined
  /** `from`: what stood there when the writing began. `then` once the server has it. */
  onSave: (from: string, to: string, then: () => void) => void
  /** Called when the field opens or closes for editing (while open, the inline refusal is hidden). */
  onWriting?: (isWriting: boolean) => void
  /** How the text looks. */
  children: (text: string) => ReactNode
}

/** A text of a template, which is changed where it stands. It is saved when its field is left. Until
    the server has it, it is a draft. */
export function InPlace({ label, text, writing, inTurn, onDrop, isLine = false, none, hint, problem, isSending, off, onSave, onWriting, children }: InPlaceProps) {
  const [isWriting, setWriting] = useState(false)
  const field = useRef<HTMLTextAreaElement & HTMLInputElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const goesBack = useRef(false)
  const tellWriting = useRef(onWriting)
  useLayoutEffect(() => {
    tellWriting.current = onWriting
  })
  useLayoutEffect(() => {
    tellWriting.current?.(isWriting)
    return () => {
      tellWriting.current?.(false)
    }
  }, [isWriting])
  const { draft, shown, write, save } = useWritten({ name: label, text, writing, isSending, off, inTurn, onSave, ...(isLine && { clean: (now: string) => now.trim() }) })
  useEffect(() => {
    if (isWriting) {
      const end = field.current?.value.length ?? 0
      field.current?.focus()
      field.current?.setSelectionRange(end, end)
    } else if (goesBack.current) {
      goesBack.current = false
      back.current?.focus()
    }
  }, [isWriting])

  const leave = () => {
    // An empty title is none. The old one stays.
    if (isLine && draft?.text.trim() === '') writing.throwAway(label)
    else save()
    setWriting(false)
  }
  const onBlur = useLeaving(leave)
  if (isWriting) {
    return (
      <div
        className="template-writing"
        onBlur={onBlur}
        onKeyDown={(event) => {
          if (event.key !== 'Escape' && !(event.key === 'Enter' && (isLine || event.metaKey))) return
          event.preventDefault()
          goesBack.current = true
          leave()
        }}
      >
        <Field label={label} hideLabel look="bare" lines={isLine ? 1 : 2} inputRef={field} value={shown} onChange={(now) => { write(isLine ? now.replace(/\s*[\r\n]+\s*/g, ' ') : now) }} />
        <p className="template-hint">{hint}</p>
      </div>
    )
  }
  const isEmpty = shown.trim() === ''
  return (
    <div>
      <MayBeOff
        ref={back}
        off={off}
        className={isEmpty ? 'template-text template-none' : 'template-text'}
        aria-label={isEmpty ? undefined : `${label}: ${holesSaid(shown)}`}
        aria-description="Press to change it"
        onPress={() => {
          setWriting(true)
        }}
      >
        {isEmpty ? none : children(shown)}
      </MayBeOff>
      <Refused what="Not saved." isKept={draft !== undefined}>{draft && problem}</Refused>
      {draft !== undefined && !isSending && off === undefined && <NotYet returnTo={() => back.current} onSave={save} onDrop={onDrop} />}
    </div>
  )
}
