import { use, useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react'
import { FromOutside } from '../../icons/marks.tsx'
import { Button, IconButton, MayBeOff } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { AllOff } from '../../parts/off.tsx'
import type { Draft } from '../../parts/drafts.ts'
import type { Place, Writing } from './props.ts'
import { useNeighbor } from './pieces.tsx'
import { SavingNote } from './saving.tsx'

/** `false`: it can't be left like that, and the field stays. `then` is for the call that sends
    it: the draft goes with it, unless somebody has written on meanwhile. */
type Save = (draft: Draft, then: () => void) => unknown

/** A text that is changed where it stands. It is saved when its field is left, and kept as a
    draft with each letter before that. */
export function useInPlace(place: Place, text: string, writing: Writing, onSave: Save) {
  const [isWriting, setWriting] = useState(false)
  const off = use(AllOff)
  const back = useRef<HTMLButtonElement>(null)
  const field = useRef<HTMLTextAreaElement & HTMLInputElement>(null)
  const goesBack = useRef(false)
  const draft = writing.drafts[place]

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

  const send = (sent: Draft) =>
    onSave(sent, () => {
      writing.putAway(place, sent.text)
    })
  const leave = () => {
    if (draft && draft.text === draft.from) writing.throwAway(place)
    // While nothing can be saved, the draft stays, and the note says so.
    else if (draft && off === undefined && send(draft) === false) return
    setWriting(false)
  }
  return {
    isWriting,
    shown: draft?.text ?? text,
    back,
    field,
    start: () => {
      if (off === undefined) setWriting(true)
    },
    stop: () => {
      setWriting(false)
    },
    save: draft && (() => send(draft)),
    onChange: (now: string) => {
      writing.writeOver(place, now, text)
    },
    /** For what is around the field. */
    around: {
      onBlur: ({ currentTarget, relatedTarget, target }: FocusEvent) => {
        // Going to another program isn't leaving the field. It still has the focus then.
        if (document.activeElement === target || currentTarget.contains(relatedTarget)) return
        leave()
      },
      onKeyDown: (event: KeyboardEvent, isOneLine = false) => {
        // A key that an input method takes never gets here: web/src/parts/composing.ts.
        const isDone = event.key === 'Enter' && (isOneLine || event.metaKey)
        if (event.key !== 'Escape' && !isDone) return
        event.preventDefault()
        goesBack.current = true
        leave()
      },
    },
  }
}

/** Begins the writing from a line of a menu. A menu that closes gives the focus back to its
    button, and that would take it from the field again. So the field comes right after that. */
export function useAfterMenu(start: () => void) {
  const waits = useRef(false)
  return {
    begin: () => {
      waits.current = true
    },
    /** For the button of the menu. */
    onFocus: () => {
      if (!waits.current) return
      waits.current = false
      start()
    },
  }
}

interface TitleProps {
  title: string
  outside: boolean
  writing: Writing
  onSave: (from: string, to: string, then: () => void) => void
}

const oneLine = (text: string) => text.replace(/\s*[\r\n]+\s*/g, ' ')

export function TitleInPlace({ title, outside, writing, onSave }: TitleProps) {
  const { back, field, ...it } = useInPlace('title', title, writing, ({ from, text }, then) => {
    if (text.trim() === '') return false
    onSave(from, text.trim(), then)
    return true
  })
  const isEmpty = it.shown.trim() === ''
  return (
    <div className="issue-title-place">
      {it.isWriting ? (
        <div
          className="issue-title"
          onBlur={it.around.onBlur}
          onKeyDown={(event) => {
            it.around.onKeyDown(event, true)
          }}
        >
          <Field
            label="Title"
            hideLabel
            look="bare"
            lines={1}
            inputRef={field}
            value={it.shown}
            onChange={(now) => {
              it.onChange(oneLine(now))
            }}
            error={isEmpty && 'An issue needs a title. Write one, or press Take the old one back.'}
          />
          {isEmpty && (
            <Button
              look="text"
              onPress={() => {
                writing.throwAway('title')
                it.stop()
              }}
            >
              Take the old one back
            </Button>
          )}
        </div>
      ) : (
        <h1 className="issue-title">
          <MayBeOff ref={back} className="issue-title-words" onPress={it.start} aria-description="Press to change it">
            <Words>{it.shown}</Words>
          </MayBeOff>
        </h1>
      )}
      {outside && <FromOutside />}
      <SavingNote place="title" writing={writing} isWriting={it.isWriting} onSave={it.save} />
    </div>
  )
}

interface TextProps {
  place: Place
  /** What it is, for VoiceOver: "Description", "Your comment". */
  label: string
  text: string
  outside: boolean
  writing: Writing
  onSave: (from: string, to: string, then: () => void) => void
  /** What it says while there is no text. */
  none?: string
  /** What stands in its foot while somebody writes. */
  foot?: ReactNode
  /** A comment has a menu instead of the usual button. Only whoever wrote it changes its
      words, but you can put each one in the trash. `whose`: "your", "agent-a’s". */
  comment?: { isMine: boolean; whose: string; onTrash: () => void }
}

export function TextInPlace({ place, label, text, outside, writing, onSave, none, foot, comment }: TextProps) {
  const [isPreview, setPreview] = useState(false)
  const { back, field, ...it } = useInPlace(place, text, writing, ({ from, text: now }, then) => {
    onSave(from, now, then)
  })
  const start = () => {
    setPreview(false)
    it.start()
  }
  const { begin, onFocus } = useAfterMenu(start)
  const neighbor = useNeighbor()
  const note = <SavingNote place={place} writing={writing} isWriting={it.isWriting} onSave={it.save} />
  if (it.isWriting) {
    return (
      <div className="issue-text">
        <div className="issue-text-field" onBlur={it.around.onBlur} onKeyDown={(event) => { it.around.onKeyDown(event) }}>
          {isPreview ? (
            <div className="issue-text-preview">
              <Markdown text={it.shown} />
            </div>
          ) : (
            <Field label={label} hideLabel look="bare" lines={2} inputRef={field} value={it.shown} onChange={it.onChange} />
          )}
          <div className="issue-text-foot">
            <span>It is saved when you leave this field.</span>
            {foot}
            <Button
              look="quiet"
              size="small"
              icon={isPreview ? 'write' : 'text'}
              onPress={() => {
                setPreview(!isPreview)
              }}
            >
              {isPreview ? 'Write on' : 'Preview'}
            </Button>
          </div>
        </div>
        {note}
      </div>
    )
  }
  if (it.shown.trim() === '' && none) {
    return (
      <div className="issue-text">
        <Button ref={back} look="quiet" size="small" icon="write" onPress={start}>
          {none}
        </Button>
        {note}
      </div>
    )
  }
  return (
    <div className="issue-text">
      {/* The pointer can press the text itself. The keys have the button beside it. */}
      <div
        className="issue-text-words"
        onClick={({ target }) => {
          const isLink = target instanceof Element && target.closest('a, button, [role=link], [tabindex="0"]')
          if (comment === undefined && !isLink && window.getSelection()?.isCollapsed !== false) start()
        }}
      >
        <Markdown text={it.shown} outside={outside} />
      </div>
      <div className="issue-text-tools">
        {comment && (
          <Menu
            label={label}
            width={190}
            returnTo={neighbor.returnTo}
            button={<IconButton ref={back} onFocus={onFocus} icon="more" label={`More about ${comment.whose} comment`} size={28} iconSize={17} />}
          >
            {comment.isMine && (
              <MenuItem icon="write" onAction={begin}>
                Edit it
              </MenuItem>
            )}
            <MenuItem
              icon="trash"
              onAction={() => {
                neighbor.note(back.current)
                comment.onTrash()
              }}
            >
              Put it in the trash
            </MenuItem>
          </Menu>
        )}
        {comment === undefined && (
          <Button ref={back} look="secondary" size="small" icon="write" label={`Change the ${label.toLowerCase()}`} onPress={start}>
            Change it
          </Button>
        )}
      </div>
      {note}
    </div>
  )
}
