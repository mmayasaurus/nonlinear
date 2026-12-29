import { useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Field } from '../../parts/field.tsx'
import { Keys } from '../../parts/keys.tsx'
import { toast } from '../../parts/toast.tsx'

interface RenameProps {
  /** What is called so: "Paper and ink". */
  name: string
  /** The names of the others. */
  taken: readonly string[]
  /** What it is, in a sentence: "A look", "A field". */
  what: string
  /** The new name, once it is one. */
  onName: (name: string) => void
  /** With Esc, or because nothing was changed. */
  onClose: () => void
}

/** Another name, written where the old one stands. Enter saves it, Esc leaves it as it was. If the
    field is left with a press elsewhere, that saves it too: nothing typed is lost without a word. */
export function Rename({ name, taken, what, onName, onClose }: RenameProps) {
  const [text, setText] = useState(name)
  /** It goes for a reason that was given already. The field also loses the focus then. */
  const isOver = useRef(false)
  const now = text.trim()
  const isTwice = now !== name && taken.some((one) => one.trim().toLowerCase() === now.toLowerCase())
  const error = now === '' ? `${what} needs a name.` : isTwice ? 'Another one is called that already.' : undefined
  const save = () => {
    if (error !== undefined) return false
    isOver.current = true
    if (now === name) onClose()
    else onName(now)
    return true
  }
  return (
    <span
      className="rename"
      // Before the list around it, which has uses of its own for these keys.
      onKeyDownCapture={(event) => {
        if (event.key !== 'Enter' && event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        if (event.key === 'Enter') save()
        else {
          isOver.current = true
          onClose()
        }
      }}
    >
      <Field
        label={`Another name for ${name}`}
        hideLabel
        look="medium"
        autoFocus
        inputRef={selectAll}
        value={text}
        onChange={setText}
        onBlur={() => {
          if (isOver.current || save()) return
          toast({ text: `“${name}” keeps its name`, note: error ?? '' })
          onClose()
        }}
        {...(error !== undefined && { error })}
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
  toast({ text: `${name} is in the trash.`, icon: <Icon name="trash" color="mut" />, action: { name: 'Undo', icon: 'undo', onPress: onUndo } })
}

