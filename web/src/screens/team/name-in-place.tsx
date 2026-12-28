import { useRef, useState } from 'react'
import { offToWrite } from '../../parts/away.ts'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { useGoesAway, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { NotSavedYet } from '../panes/not-saved-yet.tsx'
import type { Unsaved, Writing } from '../panes/store.ts'

/** Whether something of a thing is on its way, or there without the page showing it yet. */
export const isBeingSaved = (unsaved: readonly Unsaved[]) => unsaved.some(({ state }) => state === 'saving' || state === 'said')

interface NameInPlaceProps {
  /** What is called so: "Name of To do". */
  label: string
  name: string
  writing: Writing
  isOpen: boolean
  onOpen: (isOpen: boolean) => void
  /** It is on its way. */
  isSaving: boolean
  /** It keeps its name: then it is only words. */
  isFixed?: boolean
  off?: string | undefined
}

/** A name in a list that is changed right there. Enter saves it, and so does leaving it. Esc
    leaves it as it was. Until the server has it, the field stays with the words in it, and says so. */
export function NameInPlace({ name, isFixed = false, ...rest }: NameInPlaceProps) {
  const { writing, isOpen, onOpen, off } = rest
  const button = useRef<HTMLButtonElement>(null)
  if (isFixed) return <strong className="in-place-name"><Words>{name}</Words></strong>
  // Begun on another day, or refused: it is still there to go on with.
  if (isOpen || writing.isWritten) return <Written {...rest} returnTo={() => button.current} />
  return (
    <Button
      ref={button}
      look="plain"
      size="snug"
      off={offToWrite(off)}
      label={`${name}, change its name`}
      onPress={() => {
        onOpen(true)
      }}
    >
      <strong className="in-place-name"><Words>{name}</Words></strong>
    </Button>
  )
}

function Written({ label, writing, isOpen, onOpen, isSaving, off, returnTo }: Omit<NameInPlaceProps, 'name' | 'isFixed'> & { returnTo: ReturnTo }) {
  const isOurs = useRef(false)
  const box = useGoesAway<HTMLDivElement>(returnTo, () => isOurs.current)
  const [isIn, setIn] = useState(false)
  const field = useRef<HTMLInputElement>(null)
  const isMissing = writing.value.trim() === ''
  const offHere = offToWrite(off)
  return (
    <div
      ref={box}
      className="in-place"
      onKeyDown={(event) => {
        // The list around it has keys of its own, and none of them is meant here.
        event.stopPropagation()
        isOurs.current = false
        if (event.key === 'Enter' && !isMissing && offHere === undefined) writing.saveShown()
        else if (event.key === 'Escape') writing.reset()
        else return
        isOurs.current = true
        event.preventDefault()
        onOpen(false)
      }}
    >
      <Field
        label={label}
        hideLabel
        look="medium"
        inputRef={field}
        autoFocus={isOpen}
        value={writing.value}
        off={off}
        error={isMissing ? 'It needs a name.' : undefined}
        onChange={writing.onChange}
        onFocus={() => {
          setIn(true)
        }}
        onBlur={() => {
          setIn(false)
          onOpen(false)
          if (!isMissing && offHere === undefined) writing.saveTyped()
        }}
      />
      {!isMissing && <NotSavedYet {...{ writing, off, isSaving, field }} isIn={isIn || isOpen} />}
    </div>
  )
}
