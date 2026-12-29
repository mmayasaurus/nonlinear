import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, MayBeOff } from '../../parts/button.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Refused } from '../../parts/refused.tsx'
import { useLeaving } from '../issue/in-place.tsx'
import type { Writing } from '../issue/props.ts'
import { holesSaid, piecesOf } from './words.ts'

/** The drafts of a template. Each knows what stood there when its first letter came. */
export type TemplateWriting = Drafting & Pick<Writing, 'writeOver'>

/** A text with what is to be filled in marked in it. */
export function WithHoles({ children }: { children: string }) {
  return piecesOf(children).map(({ text, isHole }, i) => (isHole ? <span key={i} className="template-hole"><Words>{text}</Words></span> : <Words key={i}>{text}</Words>))
}

interface InPlaceProps {
  /** What it is, for VoiceOver, and the name of its draft. */
  label: string
  /** What stands there now. */
  text: string
  writing: TemplateWriting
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
  /** How the text looks. */
  children: (text: string) => ReactNode
}

/** A text of a template, which is changed where it stands. It is saved when its field is left. Until
    the server has it, it is a draft. */
export function InPlace({ label, text, writing, onDrop, isLine = false, none, hint, problem, isSending, off, onSave, children }: InPlaceProps) {
  const [isWriting, setWriting] = useState(false)
  const field = useRef<HTMLTextAreaElement & HTMLInputElement>(null)
  const back = useRef<HTMLButtonElement>(null)
  const goesBack = useRef(false)
  /** What was sent last. While that is on its way, the next change begins where it ends. */
  const sent = useRef<string | null>(null)
  const draft = writing.drafts[label]
  const shown = draft?.text ?? text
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
    if (draft === undefined || off !== undefined) return
    const { from, text: written } = draft
    const to = isLine ? written.trim() : written
    const before = isSending ? sent.current : null
    // It is on its way already, and stays a draft until the server has it.
    if (before === to) return
    if ((isLine && to === '') || (before === null && (to === from || to === text))) {
      writing.throwAway(label)
      return
    }
    sent.current = to
    onSave(before ?? from, to, () => { writing.putAway(label, written) })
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
        <Field label={label} hideLabel look="bare" lines={isLine ? 1 : 2} inputRef={field} value={shown} onChange={(now) => { writing.writeOver(label, isLine ? now.replace(/\s*[\r\n]+\s*/g, ' ') : now, text) }} />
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

/** That it is only a draft, and what can be done about it. It goes with a press on either. */
function NotYet({ returnTo, onSave, onDrop }: { returnTo: ReturnTo; onSave: () => void; onDrop: () => void }) {
  const box = useGoesAway<HTMLParagraphElement>(returnTo)
  return (
    <p ref={box} className="template-hint">
      This isn’t saved yet. <Button look="text" onPress={onSave}>Save it</Button> <Button look="text" onPress={onDrop}>Throw mine away</Button>
    </p>
  )
}
