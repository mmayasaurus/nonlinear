import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { Button, MayBeOff } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { plainName } from '../files/kinds.ts'
import { useLeaving } from '../issue/in-place.tsx'
import type { Writing } from '../panes/store.ts'

interface NameInPlaceProps {
  writing: Writing
  /** The name that the page has. */
  name: string
  /** The page has just been made here, so its name comes first. */
  startsHere: boolean
  /** The name as something to press. */
  back: RefObject<HTMLButtonElement | null>
  /** Somebody begins to write it, or has left it. */
  onWriting: (isWriting: boolean) => void
  off?: string | undefined
}

/** The name of a page, changed where it stands, as the title of an issue is. It is saved with
    Enter, and when its field is left. */
export function NameInPlace({ writing, name, startsHere, back, onWriting, off }: NameInPlaceProps) {
  const isEmpty = writing.value.trim() === ''
  // Somebody left the field empty and went elsewhere: then it is still there, and says so.
  const [isWriting, setWriting] = useState((startsHere || isEmpty) && off === undefined)
  /** Whether the field has the focus once it is there: not if somebody only looks at the page. */
  const takesFocus = useRef(startsHere)
  const field = useRef<HTMLTextAreaElement>(null)
  const goesBack = useRef(false)
  const say = useEffectEvent(onWriting)
  useEffect(() => {
    say(isWriting)
  }, [isWriting])
  useLayoutEffect(() => {
    if (isWriting) {
      if (!takesFocus.current) return
      field.current?.focus()
      field.current?.select()
    } else if (goesBack.current) {
      goesBack.current = false
      back.current?.focus()
    }
  }, [isWriting, back])
  const leave = (isAsked = false) => {
    // Without a name the page couldn't be found again, so the field stays and says so.
    if (isEmpty) return
    if (off === undefined) {
      if (isAsked) writing.saveShown()
      else writing.saveTyped()
    }
    setWriting(false)
  }
  const onBlur = useLeaving(leave)
  if (!isWriting) {
    return (
      <h2 className="docs-name">
        <MayBeOff
          ref={back}
          className="docs-name-words"
          aria-description="Press to change it"
          off={off}
          onPress={() => {
            takesFocus.current = true
            setWriting(true)
          }}
        >
          <Words>{plainName(isEmpty ? name : writing.value)}</Words>
        </MayBeOff>
      </h2>
    )
  }
  return (
    <div
      className="docs-name"
      onBlur={onBlur}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' && event.key !== 'Escape') return
        event.preventDefault()
        goesBack.current = !isEmpty
        leave(event.key === 'Enter')
      }}
    >
      <Field
        label="Name of this page"
        hideLabel
        look="bare"
        lines={1}
        inputRef={field}
        value={writing.value}
        onChange={(now) => {
          writing.onChange(now.replace(/\s*[\r\n]+\s*/g, ' '))
        }}
        error={isEmpty && 'A page needs a name. Write one, or press Take the old one back.'}
      />
      {isEmpty && (
        <Button
          look="text"
          onPress={() => {
            writing.reset()
            goesBack.current = true
            setWriting(false)
          }}
        >
          Take the old one back
        </Button>
      )}
    </div>
  )
}
