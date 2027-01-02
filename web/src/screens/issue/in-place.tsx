import { activeScreen } from '../../parts/panes/active.ts'
import { use, useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { FromOutside } from '../../icons/marks.tsx'
import { Button, IconButton, MayBeOff } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { inPageMenu, PageField } from '../../parts/page/page-field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { Menu, MenuItem } from '../../parts/menu.tsx'
import { offToWrite } from '../../parts/away.ts'
import { AllOff, StillWrites } from '../../parts/off.tsx'
import type { Draft } from '../../parts/drafts.ts'
import { useEditing } from '../docs/editing.ts'
import { EditingBar } from '../docs/page-foot.tsx'
import { oneLine } from '../new/draft.ts'
import { isOnItsWay, sentFrom, type Place, type Writing } from './props.ts'
import { useNeighbor } from './pieces.tsx'
import { forget, SavingNote } from './saving.tsx'

const ENDS = ['pointerup', 'pointercancel', 'dragend']
/** Whether the pointer is pressed at this moment. */
let isPressed = false
if (typeof window !== 'undefined') {
  window.addEventListener(
    'pointerdown',
    ({ button, ctrlKey }) => {
      // The menu of the browser doesn't say when the button is let go.
      isPressed = button === 0 && !ctrlKey
    },
    true,
  )
  for (const end of ENDS) window.addEventListener(end, () => (isPressed = false), true)
}

const inGuide = (node: EventTarget | null) =>
  node instanceof Element && node.closest('.guide, .guide-shade') !== null

/** For what is around a field: `leave` once the field is left. A press beside it takes the
    focus away right when it begins. If the page changed then, what was aimed at would move
    from under the pointer, and the end of the press would land beside it: the first press
    would do nothing. So the field is left once the press is over, and what was pressed has
    heard it. Moving into the guide isn't leaving the field: it stays open until focus or a
    press lands outside the field and the guide, or the screen goes away. */
export function useLeaving(leave: () => void) {
  /** As it is then, and not as it was when the press began: the press can have sent something. */
  const now = useRef(leave)
  useLayoutEffect(() => {
    now.current = leave
  })
  /** Waiting while focus is in the guide. Saved once on unmount if the screen goes away. */
  const waiting = useRef<(() => void) | null>(null)
  const stop = () => {
    waiting.current?.()
    waiting.current = null
  }
  useLayoutEffect(
    () => () => {
      const wasWaiting = waiting.current !== null
      stop()
      if (wasWaiting) now.current()
    },
    [],
  )
  return ({ currentTarget, relatedTarget, target }: FocusEvent) => {
    // Going to another program isn't leaving the field. It still has the focus then.
    if (document.activeElement === target || currentTarget.contains(relatedTarget) || inPageMenu(currentTarget, relatedTarget)) return
    const waitBesideGuide = () => {
      stop()
      const listening = new AbortController()
      let timer: ReturnType<typeof setTimeout> | undefined
      const clear = () => {
        clearTimeout(timer)
        listening.abort()
      }
      waiting.current = clear
      const leaveOnce = () => {
        if (waiting.current !== clear) return
        stop()
        now.current()
      }
      const { signal } = listening
      window.addEventListener(
        'focusin',
        ({ target: next }) => {
          if (!currentTarget.isConnected || (next instanceof Node && currentTarget.contains(next))) {
            stop()
            return
          }
          if (inGuide(next) || isPressed) return
          leaveOnce()
        },
        { capture: true, signal },
      )
      for (const end of ENDS) {
        window.addEventListener(
          end,
          ({ target: at }) => {
            if (!currentTarget.isConnected) {
              stop()
              return
            }
            if ((at instanceof Node && currentTarget.contains(at)) || inGuide(at)) return
            clearTimeout(timer)
            timer = setTimeout(() => {
              if (!currentTarget.isConnected) stop()
              else if (!currentTarget.contains(document.activeElement) && !inGuide(document.activeElement)) leaveOnce()
            })
          },
          { capture: true, signal },
        )
      }
    }
    if (
      inGuide(relatedTarget) ||
      inGuide(document.activeElement) ||
      (relatedTarget === null && currentTarget.closest('[inert]') !== null && document.querySelector('.guide') !== null)
    ) {
      waitBesideGuide()
      return
    }
    if (!isPressed) {
      stop()
      now.current()
      return
    }
    stop()
    const isOver = new AbortController()
    const over = () => {
      isOver.abort()
      // The click comes in the same turn as the end of the press, and right after it.
      setTimeout(() => {
        if (currentTarget.contains(document.activeElement) || inPageMenu(currentTarget, document.activeElement)) return
        if (currentTarget.isConnected && inGuide(document.activeElement)) waitBesideGuide()
        else now.current()
      })
    }
    for (const end of ENDS) window.addEventListener(end, over, { capture: true, signal: isOver.signal })
  }
}

/** `false`: it can't be left like that, and the field stays. `then` is for the call that sends
    it: the draft goes with it, unless somebody has written on meanwhile. */
type Save = (draft: Draft, then: () => void) => unknown

const asItIs = (text: string) => text
/** As the server keeps what is one line. */
const trimmed = (text: string) => text.trim()

/** A text that is changed where it stands. It is saved when its field is left, and kept as a
    draft with each letter before that. `isLine`: it is one line, and nothing at its ends
    counts. */
export function useInPlace(place: Place, text: string, writing: Writing, isLine: boolean, onSave: Save) {
  const [isWriting, setWriting] = useState(false)
  const off = use(AllOff)
  /** While Nonlinear is away, only saving waits. */
  const canWrite = offToWrite(off) === undefined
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

  const clean = isLine ? trimmed : asItIs
  const isGoing = isOnItsWay(writing, place)
  const sent = sentFrom(writing, place)
  /** What was sent from here is just what stands here now. */
  const isSent = draft !== undefined && sent === clean(draft.text)
  // While a change is on its way, the next one begins where that one ends.
  const from = clean(isGoing && sent !== null ? sent : (draft?.from ?? text))
  /** What was typed here last and isn't sent. If something else stands here by now, Undo
      brought words back: nobody asked to save those, so leaving the field doesn't. */
  const typed = useRef<string | null>(null)
  const write = (now: string) => {
    typed.current = now
    writing.writeOver(place, now, text)
  }

  const send = () => {
    if (!draft) return
    const { text: written } = draft
    const isGone = onSave({ from, text: clean(written) }, () => {
      writing.putAway(place, written)
    })
    if (isGone !== false) typed.current = null
    return isGone
  }
  const again = () => {
    // Without words it was another change of this place: a comment that goes into the trash.
    // What is written here was kept back then.
    if (!draft || isSent || sent === null) writing.onAgain(place)
    else send()
  }
  /** `isAsked`: by Enter. Who only looked at a text sends nothing. */
  const leave = (isAsked = false) => {
    if (draft && !isGoing && draft.text === draft.from) forget(writing, place)
    // While nothing can be saved, the draft stays, and the note says so.
    else if (draft && off === undefined) {
      if (isSent) {
        if (isAsked && !isGoing) again()
      } else if ((isAsked || typed.current === draft.text) && send() === false) return
    }
    setWriting(false)
  }
  const onBlur = useLeaving(leave)
  const shown = draft?.text ?? text
  const start = () => {
    if (canWrite) setWriting(true)
  }
  /** What stood there when a menu began the writing. Letters that come before the field has
      the focus go after it. */
  const base = useRef(shown)
  return {
    isWriting,
    shown,
    back,
    field,
    start,
    /** What a change of it says as its `from`. */
    from,
    /** For a menu whose line begins the writing: `begin` for the line, `onFocus` for the
        button of the menu. `first` is done before the field opens. */
    fromMenu: (first?: () => void) => ({
      note: () => {
        base.current = shown
      },
      start: () => {
        first?.()
        start()
      },
      typed: (letters: string) => {
        if (canWrite) write(base.current + letters)
      },
    }),
    stop: () => {
      setWriting(false)
    },
    save: draft && send,
    /** "Try again": sends what stands there now. */
    again,
    onChange: write,
    /** For what is around the field. */
    around: {
      onBlur,
      onKeyDown: (event: KeyboardEvent, isOneLine = false) => {
        // A key that an input method takes never gets here: web/src/parts/composing.ts.
        const isDone = event.key === 'Enter' && (isOneLine || event.metaKey)
        if (event.key !== 'Escape' && !isDone) return
        event.preventDefault()
        goesBack.current = true
        leave(isDone)
      },
    },
  }
}

/** Begins the writing from a line of a menu. A menu that closes gives the focus back to its
    button, and that would take it from the field again. So the field comes right after that.

    Whoever goes on typing meanwhile would lose those letters: the menu or its button gets
    them. So they are kept from the press on, and `typed` is told all of them each time. That
    ends as soon as the field has the focus and hears them itself, and also as soon as
    anything else gets it or the pointer is pressed: then they are meant for something else.
    `button` is the one of the menu. */
export function useAfterMenu(start: () => void, typed: (letters: string) => void, button: RefObject<HTMLElement | null>) {
  const waits = useRef(false)
  const listening = useRef<AbortController>(null)
  // As they are when a key comes, which is later than when the menu was drawn.
  const now = useRef(typed)
  useLayoutEffect(() => {
    now.current = typed
  })
  useEffect(() => () => listening.current?.abort(), [])
  return {
    begin: () => {
      waits.current = true
      listening.current?.abort()
      const until = new AbortController()
      listening.current = until
      let letters = ''
      let isForUs = true
      // If the field never comes, the keys are the page's again after a moment.
      const over = setTimeout(() => {
        until.abort()
        waits.current = false
      }, 2_000)
      until.signal.addEventListener('abort', () => {
        clearTimeout(over)
      })
      const always = { capture: true, signal: until.signal }
      // Where the focus goes next says whether the field still opens.
      window.addEventListener('pointerdown', () => (isForUs = false), always)
      window.addEventListener(
        'focusin',
        ({ target }) => {
          // On its way to the field, the focus goes through the menu and its button.
          if (target === button.current || (target instanceof Element && target.closest('.pop'))) return
          until.abort()
          // If it isn't the field, somebody went somewhere else, and nothing opens any more.
          waits.current = false
        },
        always,
      )
      window.addEventListener(
        'keydown',
        (event) => {
          if (!isForUs || event.key.length !== 1 || event.metaKey || event.ctrlKey) return
          event.preventDefault()
          event.stopPropagation()
          letters += event.key
          now.current(letters)
        },
        always,
      )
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

export function TitleInPlace({ title, outside, writing, onSave }: TitleProps) {
  const { back, field, ...it } = useInPlace('title', title, writing, true, ({ from, text }, then) => {
    if (text === '') return false
    onSave(from, text, then)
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
            error={isEmpty && 'Enter a title or choose “Restore previous title.”'}
          />
          {isEmpty && (
            <Button
              look="text"
              onPress={() => {
                forget(writing, 'title')
                it.stop()
              }}
            >
              Restore previous title
            </Button>
          )}
        </div>
      ) : (
        <h1 className="issue-title">
          <StillWrites>
            {/* A draft from another window can change the words during a press. It still opens this title. */}
            <MayBeOff ref={back} className="issue-title-words" again onPress={it.start} aria-description="Click to edit">
              <Words>{it.shown}</Words>
            </MayBeOff>
          </StillWrites>
        </h1>
      )}
      {outside && <FromOutside />}
      <SavingNote place="title" writing={writing} isWriting={it.isWriting} onSave={it.save} onAgain={it.again} />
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
  /** Its field has closed, after `onSave` if something was written. */
  onClosed?: (() => void) | undefined
  /** What it says while there is no text. */
  none?: string
  /** What stands in its foot while somebody writes. */
  foot?: ReactNode
  /** A comment has a menu instead of the usual button. Only whoever wrote it changes its
      words, but you can put each one in the trash. `whose`: "your", "agent-a’s". */
  comment?: { id: number; isMine: boolean; whose: string; onTrash: () => void; reply?: ((id: number) => void) | undefined }
}

/** Opens the description to write in it, as its button does. */
export const writeDescription = () => {
  activeScreen().querySelector<HTMLElement>('[data-text=description] > .issue-text-tools button, [data-text=description] > button')?.click()
}

export function TextInPlace({ place, label, text, outside, writing, onSave, onClosed, none, foot, comment }: TextProps) {
  const off = use(AllOff)
  const [isPreview, setPreview] = useState(false)
  const { back, field, ...it } = useInPlace(place, text, writing, false, ({ from, text: now }, then) => {
    onSave(from, now, then)
  })
  const start = () => {
    setPreview(false)
    it.start()
  }
  const menu = it.fromMenu(() => {
    setPreview(false)
  })
  const { begin, onFocus } = useAfterMenu(menu.start, menu.typed, back)
  const { isWriting } = it
  const closed = useEffectEvent(() => { onClosed?.() })
  useEffect(() => (isWriting ? () => { closed() } : undefined), [isWriting])
  // "Write on" leads back into the field, where the text ended.
  const wasPreview = useRef(false)
  useEffect(() => {
    if (wasPreview.current && !isPreview) {
      const end = field.current?.value.length ?? 0
      field.current?.focus()
      field.current?.setSelectionRange(end, end)
    }
    wasPreview.current = isPreview
  }, [isPreview, field])
  const neighbor = useNeighbor()
  const box = useRef<HTMLDivElement>(null)
  const edit = useEditing(box, it.shown, !!writing.drafts[place] || isOnItsWay(writing, place))
  const saved = <SavingNote place={place} writing={writing} isWriting={it.isWriting} onSave={it.save} onAgain={it.again} />
  const note = edit.session ? (
    <EditingBar key="editing" edit={edit}>
      {saved}
      {it.isWriting && (!writing.saving[place] || (writing.saving[place].state === 'saved' && writing.drafts[place])) &&
        (writing.drafts[place] ? 'Not saved yet' : 'Saved')}
    </EditingBar>
  ) : saved
  if (it.isWriting) {
    return (
      <div className="issue-text" data-text={place} onBlur={(event) => {
        if (edit.session && event.relatedTarget?.closest('.pop, .veil')) return
        it.around.onBlur(event)
      }}>
        <div className="issue-text-field" ref={box} onKeyDown={(event) => { it.around.onKeyDown(event) }}
          onFocus={({ target }) => {
            if (place === 'description' && target.matches('.page-write')) edit.begin()
          }}
        >
          {isPreview ? (
            <div className="issue-text-preview">
              <Markdown text={it.shown} outside={outside} comment={comment?.id} />
            </div>
          ) : (
            <PageField label={comment?.isMine ? 'Edit comment' : label} hideLabel look="bare" lines={2} inputRef={field} value={it.shown}
              onChange={(next) => {
                if (edit.session) edit.typed(next)
                it.onChange(next)
              }} />
          )}
          <div className="issue-text-foot">
            {/* While Nonlinear is away the field says itself where it is kept. */}
            <span>{off === undefined && 'Changes save when you leave this field.'}</span>
            {foot}
            {/* One button for both ways, pressed again and again. */}
            <Button
              again
              look="quiet"
              size="small"
              icon={isPreview ? 'write' : 'text'}
              onPress={() => {
                setPreview(!isPreview)
              }}
            >
              {isPreview ? 'Write' : 'Preview'}
            </Button>
          </div>
        </div>
        {note}
      </div>
    )
  }
  if (it.shown.trim() === '' && none) {
    return (
      <div className="issue-text" data-text={place}>
        <StillWrites>
          <Button ref={back} look="quiet" size="small" icon="write" onPress={start}>
            {none}
          </Button>
        </StillWrites>
        {note}
      </div>
    )
  }
  return (
    <div className="issue-text" data-text={place}>
      {/* The pointer can press the text itself. The keys have the button beside it. */}
      <div
        className="issue-text-words"
        onClick={({ target }) => {
          const isLink = target instanceof Element && target.closest('a, button, [role=link], [tabindex="0"]')
          if (comment === undefined && !isLink && window.getSelection()?.isCollapsed !== false) start()
        }}
      >
        <Markdown text={it.shown} outside={outside} comment={comment?.id} />
      </div>
      <div className="issue-text-tools">
        {comment && (
          <Menu
            label={label}
            width={190}
            returnTo={neighbor.returnTo}
            button={<StillWrites><IconButton ref={back} onFocus={onFocus} icon="more" label={`More about ${comment.whose} comment`} size={28} iconSize={17} /></StillWrites>}
          >
            {comment.reply && <MenuItem icon="undo" onAction={() => { comment.reply?.(comment.id) }}>Reply in room</MenuItem>}
            {comment.isMine && (
              <MenuItem
                icon="write"
                onAction={() => {
                  menu.note()
                  begin()
                }}
              >
                Edit
              </MenuItem>
            )}
            <MenuItem
              icon="trash"
              off={off}
              onAction={() => {
                neighbor.note(back.current)
                comment.onTrash()
              }}
            >
              Move to Trash
            </MenuItem>
          </Menu>
        )}
        {comment === undefined && (
          <StillWrites>
            <Button ref={back} look="secondary" size="small" icon="write" label={`Change the ${label.toLowerCase()}`} onPress={start}>
              Edit
            </Button>
          </StillWrites>
        )}
      </div>
      {note}
    </div>
  )
}
