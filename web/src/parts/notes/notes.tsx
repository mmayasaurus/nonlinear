import { useId, useRef, useState, type ReactNode } from 'react'
import { PageLinks } from '../../screens/docs/page-links.tsx'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import type { NoteView } from '../../wire/NoteView.ts'
import { Ago } from '../ago.tsx'
import { AnyWords } from '../any-words.tsx'
import { Button, IconButton } from '../button.tsx'
import { Field } from '../field.tsx'
import { useNextLine } from '../lines.ts'
import { Words } from '../long-words.tsx'
import { Markdown } from '../markdown.tsx'
import { Menu, MenuItem } from '../menu.tsx'
import { howFar, whoIs } from './said.ts'
import './notes.css'

// Notes on a spot: of a canvas now, and on lines of code later. What a note is pinned to is said by
// whoever shows it, in `where`: "on a box".

export interface People {
  owner: string
  crew: readonly { name: string; portrait: string | null }[]
}
export function Face({ who, people, size = 28 }: { who: string; people: People; size?: number }) {
  if (who === 'owner') return <Portrait name={people.owner} owner size={size} silent />
  return <Portrait name={who} face={people.crew.find(({ name }) => name === who)?.portrait} size={size} silent />
}

/** The sign of a note, with its number: at its spot, in the list and at its thread. `isPin`: at its
    spot a check mark says that it is done, because no words stand beside it there. */
export function NoteSign({ number, state, found, size = 24, isPin = false }: { number: number | null; state: NoteView['state']; found: NoteView['found']; size?: number; isPin?: boolean }) {
  return (
    <span className="note-sign" data-state={state} data-found={found} style={{ width: size, height: size }} aria-hidden="true">
      {isPin && state === 'did' ? <Icon name="check" size={Math.round(size * 0.6)} /> : (number ?? '')}
      {found === 'guess' && state !== 'settled' && <span className="note-unsure">?</span>}
    </span>
  )
}

/** All notes of a place. A press on one opens it there. */
export function NoteList<N extends NoteView>({ notes, where, now, onOpen }: {
  notes: readonly N[]
  where: (note: N) => string
  /** The one that is open. */
  now: number | null
  onOpen: (id: number) => void
}) {
  const list = useNextLine()
  return (
    <ul className="note-list" ref={list} tabIndex={-1} aria-label="Notes">
      {notes.map((note) => {
        const { says, color } = howFar(note)
        return (
          <li key={note.id} data-key={note.id} tabIndex={-1} className="note-line" data-now={note.id === now || undefined}>
            <NoteSign number={note.id} state={note.state} found={note.found} />
            <div>
              <p className="note-by"><strong><Words>{whoIs(note.author)}</Words></strong> <span>{where(note)}</span></p>
              <Button look="text" label={`Open note ${String(note.id)}: ${note.body}`} onPress={() => { onOpen(note.id) }}>
                <span className="note-first"><Words>{note.body}</Words></span>
              </Button>
              <p className="note-far" data-color={color}><Words>{says}</Words></p>
            </div>
          </li>
        )
      })}
    </ul>
  )
}

interface ThreadProps {
  note: NoteView
  where: string
  people: People
  /** What is being written as an answer. It is a draft until the server has it. */
  answer: string
  onWrite: (text: string) => void
  onAnswer: () => void
  onSettle: (settled: boolean) => void
  onTrash: () => void
  onMove?: () => void
  onClose: () => void
  /** The issue that was made of it, as a link. */
  filed?: ReactNode
  /** What has become of the spot, below what was said. */
  about?: ReactNode
  /** Chooses an agent for a note that reaches nobody. */
  give?: ReactNode
  /** What an answer changed, if it says so. */
  changed?: (ref: string) => ReactNode
  isSending: boolean
  problem?: ReactNode
  off: string | undefined
}

/** One note with its answers. Only the owner settles it: an agent can say that it is done. */
export function NoteThread({ note, where, people, answer, onWrite, onAnswer, onSettle, onTrash, onMove, onClose, filed, about, give, changed, isSending, problem, off }: ThreadProps) {
  const title = useId()
  const { says, color } = howFar(note)
  const said = [{ id: 0, author: note.author, body: note.body, at: note.at, change_ref: null as string | null }, ...note.replies]
  const isSettled = note.state === 'settled'
  const isEmpty = answer.trim() === ''
  const isDone = note.state === 'did'
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null)
  /** Somebody pressed “Not yet”, and says now what is missing. Until that is sent the note stays as it is: whoever
      made it only hears of words. It is about what was said by then: a later “Done” begins anew. */
  const [notYet, setNotYet] = useState<number | null>(null)
  const isBack = notYet === note.replies.length && isDone
  // The core says who hears the answer, and goes by it. On code it is also whoever has the issue, so there this can be nobody.
  const hears = note.hears ?? null
  const isThere = hears !== null && people.crew.some(({ name }) => name === hears)
  /** Whoever it is for, if they left the crew. */
  const left = [hears ?? note.for_who].find((who) => who !== null && who !== 'owner' && !people.crew.some(({ name }) => name === who))
  return (
    <section
      className="note-thread"
      role="dialog"
      tabIndex={-1}
      aria-labelledby={title}
      onKeyDown={(event) => {
        if (!event.currentTarget.contains(event.target as Node)) return
        if (event.key === 'Escape') {
          event.stopPropagation()
          onClose()
        }
        if (event.key === 'Enter' && event.metaKey && !isEmpty && !isSending && off === undefined) {
          event.preventDefault()
          onAnswer()
        }
      }}
    >
      <header>
        <NoteSign number={note.id} state={note.state} found={note.found} />
        <h2 id={title}>Note {note.id}, {where}</h2>
        {isDone && <span className="note-far" data-color={color} role="status">{says}</span>}
        <Menu label="More about this note" button={<IconButton icon="more" label="More" size={28} />}>
          {onMove && <MenuItem off={off} onAction={onMove}>Move note…</MenuItem>}
          <MenuItem icon="trash" off={off} onAction={onTrash}>Move to Trash</MenuItem>
        </Menu>
        <IconButton icon="close" label="Close" size={28} iconSize={14} onPress={onClose} />
      </header>
      <ol className="note-said" tabIndex={0} aria-label="Discussion">
        {said.map((one) => (
          <li key={one.id}>
            <Face who={one.author} people={people} />
            <div>
              <p className="note-by"><strong><Words>{whoIs(one.author)}</Words></strong> <span><Ago at={one.at} /></span></p>
              <NoteBody note={note.id} reply={one.id} text={one.body} />
              {one.change_ref !== null && changed?.(one.change_ref)}
            </div>
          </li>
        ))}
      </ol>
      {!isDone && <p className="note-far" data-color={color} role="status"><Words>{says}</Words></p>}
      {about !== undefined && <AnyWords>{about}</AnyWords>}
      {filed !== undefined && <p className="note-filed">{filed}</p>}
      <div className="note-answer">
        <Field label="Reply" hideLabel placeholder={isBack ? 'What’s still missing?' : 'Reply'} inputRef={field} lines={1} look="medium" value={answer} onChange={onWrite} off={off} />
      </div>
      {isBack && isThere && !('lines' in note.pin) && <p className="note-far" role="status"><Words>{`${hears} gets this at the next step.`}</Words></p>}
      {!isSettled && !isThere && give !== undefined && (
        <div className="note-give">
          <p className="note-far" role="status"><Words>{left === undefined ? 'Nobody will be notified.' : `Nobody will be notified. ${String(left)} isn’t in the crew anymore.`}</Words></p>
          {give}
        </div>
      )}
      {problem}
      <footer>
        {isBack ? <Button size="small" onPress={() => { setNotYet(null) }}>Cancel</Button> : isSettled
          ? <Button size="small" icon="undo" off={off} onPress={() => { onSettle(false) }}>Reopen</Button>
          : <Button size="small" look={isDone && isEmpty ? 'primary' : 'secondary'} icon="check" off={off} onPress={() => { onSettle(true) }}>{isDone ? 'Approve and resolve' : 'Resolve'}</Button>}
        {isDone && isEmpty && !isBack && (
          <Button
            size="small"
            off={off}
            onPress={() => {
              field.current?.focus()
              setNotYet(note.replies.length)
            }}
          >
            Not yet
          </Button>
        )}
        {(!isEmpty || isBack) && <Button size="small" look="primary" keys="⌘ Enter" isDisabled={isEmpty} isPending={isSending} off={off} onPress={onAnswer}>{isBack ? 'Send back' : 'Reply'}</Button>}
      </footer>
    </section>
  )
}

export function NoteBody({ note, reply = 0, text }: { note: number; reply?: number; text: string }) {
  return <PageLinks source={reply === 0 ? { note } : { reply }} text={text}><Markdown text={text} /></PageLinks>
}
