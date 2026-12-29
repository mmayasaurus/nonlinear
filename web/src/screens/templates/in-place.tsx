import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, MayBeOff } from '../../parts/button.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useLeaving } from '../issue/in-place.tsx'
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
  writing: Drafting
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
  /** How the text looks. */
  children: (text: string) => ReactNode
}

/** A text of a template, which is changed where it stands. It is saved when its field is left. Until
    the server has it, it is a draft. */
export function InPlace({ label, text, writing, isLine = false, none, hint, problem, isSending, off, onSave, children }: InPlaceProps) {
  const [isWriting, setWriting] = useState(false)
  const field = useRef<HTMLTextAreaElement & HTMLInputElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const goesBack = useRef(false)
  const from = useRef(text)
  const written = writing.drafts[label]?.text
  const shown = written ?? text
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

  const save = () => {
    if (written === undefined || off !== undefined) return
    if (written === text || (isLine && written.trim() === '')) writing.throwAway(label)
    else onSave(from.current, isLine ? written.trim() : written, () => { writing.putAway(label, written) })
  }
  const leave = () => {
    save()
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
        <Field label={label} hideLabel look="bare" lines={isLine ? 1 : 2} inputRef={field} value={shown} onChange={(now) => { writing.write(label, isLine ? now.replace(/\s*[\r\n]+\s*/g, ' ') : now) }} />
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
          from.current = text
          setWriting(true)
        }}
      >
        {isEmpty ? none : children(shown)}
      </MayBeOff>
      <Refused what="Not saved." isKept={written !== undefined}>{problem}</Refused>
      {written !== undefined && !isSending && off === undefined && (
        <p className="template-hint">This isn’t saved yet. <Button look="text" onPress={save}>Save it</Button></p>
      )}
    </div>
  )
}
