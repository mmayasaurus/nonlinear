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
  /** The text below. Whoever has just named a new page with Enter goes on writing there: on the name,
      the first space would open it again. */
  onward?: (() => HTMLElement | null | undefined) | undefined
  /** Somebody begins to write it, or has left it. */
  onWriting: (isWriting: boolean) => void
  off?: string | undefined
}

/** The name of a page, changed where it stands, as the title of an issue is. It is saved with
    Enter, and when its field is left. */
export function NameInPlace({ writing, name, startsHere, back, onward, onWriting, off }: NameInPlaceProps) {
  const isEmpty = writing.value.trim() === ''
  // Somebody left the field empty and went elsewhere: then it is still there, and says so.
  const [isWriting, setWriting] = useState((startsHere || isEmpty) && off === undefined)
  /** Whether the field has the focus once it is there: not if somebody only looks at the page. */
  const takesFocus = useRef(startsHere)
  /** It is new only until somebody has been there once. Here it stays so. */
  const [isNew] = useState(startsHere)
  const field = useRef<HTMLTextAreaElement>(null)
  const goesBack = useRef(false)
  const goesOn = useRef(false)
  const say = useEffectEvent(onWriting)
  const next = useEffectEvent(() => (goesOn.current ? onward?.() : undefined) ?? back.current)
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
      next()?.focus()
      goesOn.current = false
    }
  }, [isWriting])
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
          aria-description="Click to rename"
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
        goesOn.current = event.key === 'Enter' && isNew
        leave(event.key === 'Enter')
      }}
    >
      <Field
        label="Page name"
        hideLabel
        look="bare"
        lines={1}
        inputRef={field}
        value={writing.value}
        onChange={(now) => {
          writing.onChange(now.replace(/\s*[\r\n]+\s*/g, ' '))
        }}
        error={isEmpty && 'Enter a page name or choose Restore previous name.'}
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
          Restore previous name
        </Button>
      )}
    </div>
  )
}
