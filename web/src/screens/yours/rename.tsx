import { use, useEffect, useEffectEvent, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { BothValues } from '../../parts/both-values.tsx'
import type { Draft } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { Keys } from '../../parts/keys.tsx'
import { Words } from '../../parts/long-words.tsx'
import { AllOff } from '../../parts/off.tsx'
import { toast } from '../../parts/toast.tsx'
import { useStay } from './not-saved.ts'

interface RenameProps {
  /** What is called so: "Paper and ink". */
  name: string
  /** The names of the others. */
  taken: readonly string[]
  /** What it is, in a sentence: "A look", "A field". */
  what: string
  /** The new name, once it is one. `from`: the one that it takes the place of, as it was seen here. */
  onName: (name: string, from: string) => void
  /** With Esc, or because nothing was changed. */
  onClose: () => void
  /** The server is away. Then nothing is saved, and the words wait here until it is back. */
  off?: string | undefined
}

/** Another name, written where the old one stands. Enter saves it, Esc leaves it as it was. If the
    field is left with a press elsewhere, that saves it too: nothing typed is lost without a word. */
export function Rename({ name, taken, what, onName, onClose, off: own }: RenameProps) {
  const around = use(AllOff)
  const off = own ?? around
  const [text, setText] = useState(name)
  /** The name that stood there. Somebody else can give it another one meanwhile. */
  const [seen, setSeen] = useState(name)
  const [isOther, setOther] = useState(false)
  if (seen !== name) {
    setSeen(name)
    if (text === seen) setText(name)
    else setOther(true)
  }
  /** It goes for a reason that was given already. The field also loses the focus then. */
  const isOver = useRef(false)
  const now = text.trim()
  useStay(() => !isOver.current && now !== '' && now !== name, 'Press Enter to save the new name or Esc to cancel.')
  const isTwice = now !== name && taken.some((one) => one.trim().toLowerCase() === now.toLowerCase())
  const error = now === '' ? `${what} needs a name.` : isTwice ? 'This name is already in use.' : undefined
  const save = () => {
    if (error !== undefined) return false
    isOver.current = true
    if (now === name) onClose()
    else onName(now, name)
    return true
  }
  // Its line can go, in another window for example, and the page can be left. What was written is
  // never gone without a word.
  const box = useRef<HTMLSpanElement>(null)
  const lose = useEffectEvent((isLineGone: boolean) => {
    if (isOver.current || now === '' || now === name) return
    isOver.current = true
    toast({ text: `“${now}” wasn’t saved`, note: isLineGone ? `“${name}” is no longer available.` : off === undefined ? `“${name}” wasn’t renamed. Press Enter to save a new name.` : `“${name}” wasn’t renamed. ${off}.` })
  })
  useEffect(() => {
    const [list, line] = [box.current?.closest('[role=grid], ul'), box.current?.closest('[data-key]')]
    return () => {
      // If only this field goes, as when the window around the list closes, the line is still there.
      lose(list?.isConnected === true && line?.isConnected !== true)
    }
  }, [])
  return (
    <span
      ref={box}
      className="rename"
      // Before the list around it, which has uses of its own for these keys.
      onKeyDownCapture={(event) => {
        if (event.key !== 'Enter' && event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        if (event.key === 'Enter') {
          if (off === undefined) save()
        } else {
          isOver.current = true
          onClose()
        }
      }}
    >
      <Field
        label={`New name for ${name}`}
        hideLabel
        look="medium"
        autoFocus
        inputRef={selectAll}
        value={text}
        off={off}
        onChange={setText}
        onBlur={() => {
          // A click elsewhere mustn't accept writing over a name changed in another window.
          if (isOver.current || off !== undefined || isOther || save()) return
          isOver.current = true
          toast({ text: `“${name}” wasn’t renamed`, note: error ?? '' })
          onClose()
        }}
        {...(error !== undefined && { error })}
        {...(isOther && error === undefined && { hint: <>The name changed while you were editing. It’s now “<Words>{name}</Words>”.</> })}
      />
      <Keys press={['Enter']} />
    </span>
  )
}

/** One and the same function, or it would mark the words with each letter. */
function selectAll(field: HTMLInputElement | HTMLTextAreaElement | null) {
  field?.select()
}

/** After something went to the trash. Undo brings it back. */
export function saidInTrash(name: string, onUndo: () => void) {
  toast({ text: `${name} is in Trash.`, icon: <Icon name="trash" color="mut" />, action: { name: 'Undo', icon: 'undo', onPress: onUndo } })
}

/** A resumed draft can be older than the name shown when this dialog opened. */
export function useNameReview(current: string | undefined, draft: Draft | undefined, off: string | undefined, save: () => void, keep: () => void) {
  const [open, setOpen] = useState(false)
  const changed = current !== undefined && draft !== undefined && draft.from !== current && draft.text.trim() !== current
  if (open && !changed) setOpen(false)
  const close = () => { setOpen(false) }
  return {
    changed,
    submit: changed ? () => { setOpen(true) } : save,
    question: changed && <BothValues title="Which name do you want to keep?" isOpen={open} onClose={close}
      texts={[
        { title: 'Current name', face: null, note: 'Saved', text: current, press: 'Keep current', onPress: () => { close(); keep() } },
        { title: 'Your draft', face: null, note: 'Not saved yet', text: draft.text.trim(), press: 'Use mine', off, onPress: () => { close(); save() } },
      ]} />,
  }
}
