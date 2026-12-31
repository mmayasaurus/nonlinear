import { use, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { FileTrigger } from 'react-aria-components/FileTrigger'
import { InputContext } from 'react-aria-components/Input'
import { Icon } from '../../icons/icon.tsx'
import { StatusMark } from '../../icons/marks.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { sendKeyHint, sendsHere } from '../../keys.ts'
import { Button, IconButton } from '../../parts/button.tsx'
import { isComposing } from '../../parts/composing.ts'
import { textOf, type Drafting, type Sending } from '../../parts/drafts.ts'
import { Field } from '../../parts/field.tsx'
import { PAUSE } from '../../parts/hanging.ts'
import { Keys } from '../../parts/keys.tsx'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { AllOff } from '../../parts/off.tsx'
import type { Piece } from '../../parts/pieces.ts'
import { Refused } from '../../parts/refused.tsx'
import { useSendGuard, useSendWith } from '../../parts/send-with.ts'
import { isUnseen, type Came, type Change } from '../../parts/seen.ts'
import { CODE_QUOTES_DRAFT, composeWithQuotes, readQuotesDraft, removeQuoteFromDraft, removeSentQuotesFromDraft, type CodeQuote } from '../../parts/side-tabs/code-quote.ts'
import { DraftQuoteTags } from '../../parts/side-tabs/quote-tags.tsx'
import type { Name } from './made-of.ts'
import { choicesFor, firstOf, givenAfter, placeOf, readGiven, resolveGiven, takenAfter, writeGiven, writtenOf, type CanBeNamed, type Closed, type Mention } from './naming.ts'
import type { RoomHere } from './props.ts'
import { useNow } from './use-now.ts'
import { choiceSaid, hearingSaid } from './words.ts'

/** What is written in a room, among its drafts. An issue's room has the drafts of its issue, and
    so this is the comment that its page has too. */
export const WORDS = 'comment'
/** Who of the names in there counts, one on each line. */
export const NAMES = 'comment names'

/** These belong to the same comment, but only the room can send them. */
export const roomExtras: Readonly<Record<string, string>> = {
  [NAMES]: 'mentions', 'room reply': 'a reply', 'room file': 'a file', [CODE_QUOTES_DRAFT]: 'quoted code',
}

/** A file that goes along with the next message. */
export interface GoingAlong {
  key: string
  name: string
  /** `here`: the server has it. */
  state: 'sending' | 'here' | { refused: string }
}

export interface WriteProps {
  here: RoomHere
  can: { special: readonly CanBeNamed[]; here: readonly CanBeNamed[]; others: readonly CanBeNamed[] }
  writing: Drafting
  saying: Sending
  files: readonly GoingAlong[]
  off: string | undefined
  field: RefObject<HTMLTextAreaElement | null>
  small: boolean
  onSay: (text: string, names: Name[], files: readonly string[], then: () => void) => unknown
  onAddFiles?: ((files: File[]) => void) | undefined
  onLeaveOut?: ((key: string) => void) | undefined
  onOpenQuote?: ((quote: CodeQuote) => void) | undefined
}

/** What the field is called, by the kind of the room. */
function calledFor(room: RoomHere['room']): string {
  if (room === 'everyone') return 'Write to everybody'
  if ('one' in room) return 'Write a direct message'
  if ('project' in room) return 'Write to everybody who works here'
  return 'issue' in room ? 'Write to everybody in this room' : 'Write to both'
}

/** The same in the field itself where there is less space. VoiceOver hears all of it anyway. */
const shortFor = (room: RoomHere['room']) => (typeof room === 'object' && ('pair' in room || 'one' in room) ? calledFor(room) : 'Write to everybody')

export function keepMessage(writing: Drafting, saying: Sending, now: string, counts: readonly Mention[]) {
  saying.changed?.()
  if (now === '') writing.throwAway(WORDS)
  else writing.write(WORDS, now)
  const was = textOf(writing, NAMES)
  const list = writeGiven(now, counts)
  if (list === was) return
  if (list === '') writing.throwAway(NAMES)
  else writing.write(NAMES, list)
}

/** The line to write in, the list of names behind an @, and who hears it. */
export function Write({ here, can, writing, saying, files, off, field, small, onSay, onAddFiles, onLeaveOut, onOpenQuote }: WriteProps) {
  const around = use(AllOff)
  const sendWith = useSendWith('enter')
  const text = textOf(writing, WORDS)
  const quotes = useMemo(() => readQuotesDraft(writing), [writing])
  const all = useMemo(() => [...can.special, ...can.here, ...can.others], [can])
  const keptNames = textOf(writing, NAMES)
  // Only what stands in the text. A part of it can have been sent and gone meanwhile, and a name can
  // have been the beginning of the one that was taken.
  const given = useMemo(() => resolveGiven(text, readGiven(keptNames), all), [text, keptNames, all])
  const { pieces: named, chosen, active, tooLong } = useMemo(() => writtenOf(text, given, all), [text, given, all])

  // What stands in the field when an answer comes. Nothing if this room isn't looked at any more.
  const latest = useRef<string | null>(text)
  useLayoutEffect(() => {
    latest.current = text
    return () => { latest.current = null }
  })

  const names = useNames({ text, all, active, tooLong, field, onTake: (one, at, caret) => {
    const next = takenAfter({ text, given }, at, caret, one, all)
    keepMessage(writing, saying, next.text, next.given)
    return next
  } })
  const pasted = useRef(false)
  const footId = useId()
  const isEmpty = text.trim() === '' && files.length === 0 && quotes.length === 0
  const held = files.some(({ state }) => state === 'sending') ? 'Not before the files are here' : files.some(({ state }) => state !== 'here') ? 'Leave out the file that didn’t get here' : undefined
  const why = off ?? held
  const guard = useSendGuard(saying.isSaving)
  const send = () => {
    // A key sends as little as the button does.
    if (isEmpty || saying.isSaving || why !== undefined || around !== undefined) return
    guard.run(() => {
      const sentText = composeWithQuotes(quotes, text.trim())
      const started = onSay(sentText, chosen.map(({ name }) => name), files.map(({ key }) => key), () => {
        writing.putAway(WORDS, text)
        removeSentQuotesFromDraft(writing, quotes)
        // Whoever has written on meanwhile keeps the names, also in another field for the same room.
        // Those that are left without their text count for nothing, and go with the next letter.
        if (latest.current === text) writing.throwAway(NAMES)
      })
      // The button turns itself off once the field is empty, and would lose the focus.
      if (started !== false) field.current?.focus()
      return started
    })
  }

  return (
    <div
      className="room-write"
      onPasteCapture={() => { pasted.current = true }}
      onDropCapture={() => { pasted.current = true }}
      onSelect={names.look}
      onBlur={names.leave}
      onFocus={names.look}
      onKeyDown={(event) => {
        if (isComposing(event) || names.onKeyDown(event) || !sendsHere(event, sendWith)) return
        event.preventDefault()
        if (!event.repeat) send()
      }}
    >
      <p className="unseen" role="status">{names.said}</p>
      <DraftQuoteTags quotes={quotes} onRemove={(key) => { removeQuoteFromDraft(writing, key) }} onOpen={onOpenQuote} />
      <Along files={files} onLeaveOut={onLeaveOut} />
      <Field
        label={calledFor(here.room)}
        hideLabel
        placeholder={small ? shortFor(here.room) : calledFor(here.room)}
        lines={1}
        inputRef={field}
        value={text}
        {...names.forField}
        aria-describedby={footId}
        onChange={(now) => {
          const isTyped = !pasted.current
          pasted.current = false
          const caret = field.current?.selectionStart ?? undefined
          keepMessage(writing, saying, now, givenAfter({ text, given }, now, isTyped, all, caret))
          names.look()
        }}
        icon={<Marked pieces={named} field={field} />}
        end={
          <>
            {onAddFiles && <AddFile onAdd={onAddFiles} off={off} />}
            <Button look="primary" label="Send" icon="send" isDisabled={isEmpty && why === undefined && around === undefined} isPending={saying.isSaving} off={why} onPress={send}>
              {null}
            </Button>
          </>
        }
      />
      {/* Behind the field, so that Shift and Tab leave it for what stands before it. */}
      {names.list && <NamesList {...names.list} can={can} here={here} />}
      <Refused isKept>{saying.refused}</Refused>
      <Foot id={footId} here={here} chosen={chosen} tooLong={tooLong} text={text} />
      <p className="field-hint">{sendKeyHint(sendWith)}</p>
    </div>
  )
}

/** Who hears this, before anything is sent. It describes the field, so VoiceOver reads it there.
    And it is said when it changes without anybody writing: an agent that is named left, for
    example. */
function Foot({ id, here, chosen, tooLong, text }: { id: string; here: RoomHere; chosen: readonly CanBeNamed[]; tooLong: boolean; text: string }) {
  const now = useNow()
  const says = hearingSaid(
    {
      room: here.room,
      named: chosen.flatMap(({ agent }) => agent ?? []),
      everybody: chosen.some(({ name }) => name === 'everybody'),
      asHolder: chosen.some(({ name }) => name === 'holder'),
      holder: here.holder,
      both: here.agents,
      circle: here.hasCircle,
      tooLong,
    },
    now,
  )
  const [was, setWas] = useState({ text, says, isTold: false })
  if (was.text !== text || was.says !== says) setWas({ text, says, isTold: text !== '' && was.text === text })
  return (
    <>
      <p id={id} className="room-foot"><Words>{says}</Words></p>
      <p className="unseen" role="status">{was.isTold && <Words>{was.says}</Words>}</p>
    </>
  )
}

// ---------- The names in the field ----------

/** The ground behind each name that counts. A field can only show plain letters, so this lies
    behind it with the same text in the same place, and nobody hears it. */
function Marked({ pieces, field }: { pieces: readonly Piece[]; field: RefObject<HTMLTextAreaElement | null> }) {
  const box = useRef<HTMLDivElement>(null)
  const hasNames = pieces.some(({ is }) => is === 'name')
  useLayoutEffect(() => {
    if (!hasNames) return
    const [at, under] = [field.current, box.current]
    if (!at || !under) return
    // A long text scrolls in its field, and has a scroll bar on some Macs.
    const follow = () => {
      under.style.width = `${String(at.clientWidth)}px`
      under.style.height = `${String(at.clientHeight)}px`
      under.scrollTop = at.scrollTop
    }
    follow()
    at.addEventListener('scroll', follow, { passive: true })
    const sizes = new ResizeObserver(follow)
    sizes.observe(at)
    return () => {
      at.removeEventListener('scroll', follow)
      sizes.disconnect()
    }
  }, [field, hasNames])
  if (!hasNames) return <span hidden />
  return (
    <div ref={box} className="room-marked" aria-hidden="true">
      {pieces.map((piece, i) => (piece.is === 'name' ? <mark key={i}><span>{piece.text}</span></mark> : <span key={i}>{piece.text}</span>))}
      {/* A line break at the end is only a line if something stands behind it. */}
      <span>{'\u200b'}</span>
    </div>
  )
}

// ---------- The list behind an @ ----------

interface UseNames {
  text: string
  all: readonly CanBeNamed[]
  active: readonly Mention[]
  tooLong: boolean
  field: RefObject<HTMLTextAreaElement | null>
  /** Puts the name into the text. Gives back where the caret stands then. */
  onTake: (one: CanBeNamed, at: number, caret: number) => { text: string; caret: number }
}

interface ListProps {
  id: string
  keys: readonly string[]
  marked: string | undefined
  onTake: (key: string) => void
  onMark: (key: string) => void
}

const LIST = ['names']

/** The keyboard stays in the field, and the list shows which name is marked. The field says so
    with `aria-activedescendant`. VoiceOver doesn't read every change of that, and React Aria says
    such a line once more in a live region of its own for the same reason. So does this. */
function useNames({ text, all, active, tooLong, field, onTake }: UseNames) {
  const id = useId()
  const [caret, setCaret] = useState<number | null>(null)
  /** The list of this @ is closed: with Esc, or because a name was taken from it. */
  const [closed, setClosed] = useState<Closed | null>(null)
  const [mark, setMark] = useState<{ typed: string; key: string } | null>(null)
  const found = caret === null || tooLong ? null : choicesFor(text, Math.min(caret, text.length), all, active)
  // It stays closed as long as that @ is there, wherever it goes and whatever stands behind it.
  const at = closed && placeOf(closed, text)
  if (closed && at === null) setClosed(null)
  else if (closed && at !== null && closed.text !== text) setClosed({ at, text })
  const open = found && found.at !== at ? found : null

  const first = open ? firstOf(open.keys, open.typed, all) : undefined
  const marked = open && mark && mark.typed === open.typed && open.keys.includes(mark.key) ? mark.key : first

  // Enter waits on a line that came to be marked in the moment in which somebody else changed
  // the list: `isUnseen` is the rule of all lists.
  const came = useRef<Came | null>(null)
  const changes = useRef<Change[]>([])
  const keys = open?.keys.join('\n')
  const before = useRef({ keys, typed: open?.typed, marked })
  useLayoutEffect(() => {
    const was = before.current
    before.current = { keys, typed: open?.typed, marked }
    const at = performance.now()
    if (keys !== undefined && was.keys !== undefined && was.keys !== keys && was.typed === open?.typed) {
      changes.current = [...changes.current.filter((one) => at - one.at < 2 * PAUSE), { at, lists: LIST }]
    }
    if (marked !== was.marked) came.current = marked === undefined ? null : { key: marked, at, from: 'names', to: 'names' }
  })

  // The caret stands behind the name once the field shows the new text.
  const goTo = useRef<{ text: string; caret: number } | null>(null)
  useLayoutEffect(() => {
    const to = goTo.current
    if (!to || to.text !== text) return
    goTo.current = null
    field.current?.setSelectionRange(to.caret, to.caret)
  }, [text, field])

  const look = () => {
    const at = field.current
    if (!at || at !== document.activeElement) return
    setCaret(at.selectionStart === at.selectionEnd ? at.selectionStart : null)
  }
  const take = (key: string) => {
    const one = all.find((some) => some.key === key)
    if (!one || !open || caret === null) return
    const now = onTake(one, open.at, caret)
    goTo.current = now
    setClosed({ at: open.at, text: now.text })
    setCaret(now.caret)
    field.current?.focus()
  }
  const move = (by: 1 | -1) => {
    if (!open) return
    const at = open.keys.indexOf(marked ?? '')
    const next = open.keys[(at + by + open.keys.length) % open.keys.length]
    if (next !== undefined) setMark({ typed: open.typed, key: next })
  }
  /** Whether the key was for the list. */
  const onKeyDown = (event: KeyboardEvent): boolean => {
    if (!open || marked === undefined || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return false
    if (event.key === 'ArrowDown') move(1)
    else if (event.key === 'ArrowUp') move(-1)
    else if (event.key === 'Enter' || event.key === 'Tab') {
      if (!event.repeat && !isUnseen(performance.now(), came.current, changes.current, LIST)) take(marked)
    } else if (event.key === 'Escape') setClosed({ at: open.at, text })
    else return false
    event.preventDefault()
    // Nothing around the field may take it as well: Esc closes only the list.
    event.stopPropagation()
    return true
  }

  const line = (key: string) => `${id}-${key.replace(' ', '-')}`
  return {
    look,
    leave: () => { setCaret(null) },
    onKeyDown,
    list: open && marked !== undefined ? { id, keys: open.keys, marked, onTake: take, onMark: (key: string) => { setMark({ typed: open.typed, key }) } } : null,
    said: open && marked !== undefined ? <SaidOf one={all.find(({ key }) => key === marked)} many={open.keys.length} /> : null,
    forField: {
      'aria-autocomplete': 'list' as const,
      ...(open && marked !== undefined && { 'aria-controls': id, 'aria-activedescendant': line(marked) }),
    },
  }
}

function SaidOf({ one, many }: { one: CanBeNamed | undefined; many: number }) {
  const now = useNow()
  if (!one) return null
  return <Words>{`${one.label}${one.agent ? `. ${choiceSaid(one.agent, now)}` : ''}. One of ${String(many)}`}</Words>
}

function NamesList({ id, keys, marked, onTake, onMark, can, here }: ListProps & Pick<WriteProps, 'can' | 'here'>) {
  const now = useNow()
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [marked])
  const lead = (one: CanBeNamed): ReactNode => {
    if (one.agent) return <Portrait name={one.label} face={one.agent.portrait} size={26} silent />
    return one.name === 'holder' ? <StatusMark kind={here.status ?? 'progress'} size={20} silent /> : <Icon name="rooms" size={20} color="mut" />
  }
  const says = (one: CanBeNamed) => {
    if (one.agent) return choiceSaid(one.agent, now)
    if (one.name === 'everybody') return 'Uses a bit of everybody’s plan'
    return here.holder ? `${here.holder.name}, right now` : 'Nobody, right now'
  }
  const group = (title: string | null, some: readonly CanBeNamed[]) => {
    const shown = some.filter(({ key }) => keys.includes(key))
    if (shown.length === 0) return null
    const lines = shown.map((one) => (
      <div
        key={one.key}
        id={`${id}-${one.key.replace(' ', '-')}`}
        role="option"
        aria-selected={one.key === marked}
        data-key={one.key}
        className="room-name"
        onPointerMove={() => { if (one.key !== marked) onMark(one.key) }}
        onClick={() => { onTake(one.key) }}
      >
        <span className="room-name-face">{lead(one)}</span>
        <strong><Words>{one.label}</Words></strong>
        <span className="room-name-says"><Words>{says(one)}</Words></span>
      </div>
    ))
    if (title === null) return lines
    return (
      <div role="group" aria-label={title}>
        <p className="room-names-title" aria-hidden="true"><Words>{title}</Words></p>
        {lines}
      </div>
    )
  }
  return (
    // The field keeps the keyboard, wherever in here somebody presses.
    <div className="room-names" onMouseDown={(event) => { event.preventDefault() }}>
      {/* It scrolls, and the arrows go through it from the field. Tab in the field takes a name. */}
      <div ref={list} id={id} role="listbox" tabIndex={0} aria-label="Whom do you want to reach?" className="room-names-list">
        {group(null, can.special)}
        {group(here.room === 'everyone' ? 'Everybody' : 'In this room', can.here)}
        {group('Not in this room yet', can.others)}
      </div>
      <p className="room-names-keys" aria-hidden="true">
        <span><Keys press={['↑', '↓']} /> Choose</span>
        <span><Keys press={['⏎']} /> Take it</span>
      </p>
    </div>
  )
}

// ---------- Files ----------

/** Opens the Mac's window to choose files. Its hidden input is one of React Aria's. Inside a
    `Field` it would take the field's text for its own, so it is told that there is none. */
function AddFile({ onAdd, off }: { onAdd: (files: File[]) => void; off: string | undefined }) {
  return (
    <InputContext value={null}>
      <FileTrigger allowsMultiple onSelect={(files) => { if (files?.length) onAdd([...files]) }}>
        <IconButton icon="clip" label="Add a file" size={32} off={off} />
      </FileTrigger>
    </InputContext>
  )
}

function Along({ files, onLeaveOut }: Pick<WriteProps, 'files' | 'onLeaveOut'>) {
  const list = useNextLine()
  if (files.length === 0) return null
  return (
    <ul ref={list} className="room-along" aria-label="Goes along">
      {files.map(({ key, name, state }) => (
        <li key={key} data-key={key} data-wrong={typeof state === 'object' || undefined}>
          <Icon name={typeof state === 'object' ? 'blocked' : 'file'} size={16} />
          <span>
            <strong><Words>{name}</Words></strong>
            {state === 'sending' && ' On its way…'}
            {typeof state === 'object' && <> <Words>{state.refused}</Words></>}
          </span>
          {onLeaveOut && <IconButton icon="close" iconSize={12} label={`Leave out ${name}`} size={26} onPress={() => { onLeaveOut(key) }} />}
        </li>
      ))}
    </ul>
  )
}
