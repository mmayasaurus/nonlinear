import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Menu, MenuItem, MenuSection } from '../../parts/menu.tsx'
import { Face, NoteSign, type People } from '../../parts/notes/notes.tsx'
import { howFar, type CodeNote } from '../../parts/notes/said.ts'
import { WhileHere } from '../../parts/while-here.tsx'
import type { QuotedCode } from '../../wire/QuotedCode.ts'
import { Problem } from '../panes/sending.tsx'
import { asOneLine } from '../said/folders.ts'
import { Cell, type Marked } from './changes.tsx'
import { compare, linesOf, named } from './compare.ts'
import { nameOf } from './files.ts'

// Notes on lines, as the Code tab shows them. They ask for nothing: `use-notes.tsx` gives them what the
// store has, and the gallery what it made up.

export const linesCalled = ({ from, to }: Pick<Marked, 'from' | 'to'>) => from === to ? `line ${String(from)}` : `lines ${String(from)} to ${String(to)}`
export const whereOf = ({ pin: { lines } }: CodeNote) => `${asOneLine(nameOf(lines.path))}, ${linesCalled(lines)}`

/** How far a note is, for the list: what has become of its lines comes first, because it needs somebody. */
function standing(note: CodeNote): { says: string; color: 'done' | 'prog' | 'mut' } {
  if (note.state === 'settled') return howFar(note)
  if (note.found === 'lost') return { says: 'Lines are gone', color: 'mut' }
  if (note.found === 'guess') return { says: 'Moved', color: 'prog' }
  if (note.state === 'did' || (note.replies.at(-1)?.author ?? 'owner') !== 'owner') return { says: 'Answered', color: 'done' }
  return { says: 'Open', color: 'mut' }
}

export function LineSign({ note, isOpen, onOpen }: { note: CodeNote; isOpen: boolean; onOpen: () => void }) {
  return (
    <Button look="text" size="small" label={`${isOpen ? 'Close' : 'Open'} note ${String(note.id)}: ${note.body}`} onPress={onOpen}>
      <NoteSign number={note.id} state={note.state} found={note.found} size={22} isPin />
    </Button>
  )
}

/** At the top of the file: the notes whose lines are gone, with the lines as they were. */
export function LostNotes({ notes, open, onOpen }: { notes: readonly CodeNote[]; open: number | null; onOpen: (note: number | null) => void }) {
  return (
    <ul className="code-lost" aria-label="Notes on lines that are gone">
      {notes.map((note) => (
        <li key={note.id}>
          <div><LineSign note={note} isOpen={note.id === open} onOpen={() => { onOpen(note.id === open ? null : note.id) }} /> <span>These lines are gone. This is how they looked.</span></div>
          <pre tabIndex={0} role="region" aria-label={`The lines of note ${String(note.id)} as they were`}><Words>{note.pin.lines.quote.lines}</Words></pre>
        </li>
      ))}
    </ul>
  )
}

export function Writing({ spot, text, onWrite, to, askable, people, onTo, onSend, onCancel, isSending, problem, off }: {
  spot: Marked
  text: string
  onWrite: (text: string) => void
  /** Who gets it. Nothing: whoever works on the issue next. */
  to: string | null
  askable: readonly { name: string; says: string }[]
  people: People
  onTo: (name: string) => void
  onSend: () => void
  onCancel: () => void
  isSending: boolean
  problem: string | undefined
  off: string | undefined
}) {
  const isEmpty = text.trim() === ''
  const its = askable.find(({ name }) => name === to)
  return (
    <section className="code-write" aria-label={`New note on ${linesCalled(spot)}`}
      onKeyDown={(event) => {
        if (!event.currentTarget.contains(event.target as Node)) return
        if (event.key === 'Escape') {
          event.stopPropagation()
          // Its answer has to have a place where it can be read.
          if (!isSending) onCancel()
        }
        if (event.key === 'Enter' && event.metaKey && !isEmpty && !isSending && off === undefined) {
          event.preventDefault()
          onSend()
        }
      }}>
      <p><Icon name="comment" size={15} /> A note on {linesCalled(spot)}{spot.side === 'before' && ' of the version before'}</p>
      <Field label="Your note" hideLabel placeholder="What should change, or what do you want to know?" lines={2} look="medium" value={text} onChange={onWrite} off={off} />
      <Problem>{problem}</Problem>
      <footer>
        {askable.length > 0 && <Menu label="Who gets this note" side="bottom start" width={300}
          button={<Button size="small" look="quiet" icon={to === null ? 'person' : <Face who={to} people={people} size={20} />}>{to === null ? 'To the next agent' : `To ${to}`}</Button>}>
          <MenuSection title="Who gets this note" value={to} onChange={onTo}>
            {askable.map(({ name, says }) => <MenuItem key={name} id={name} text={name} icon={<Face who={name} people={people} size={22} />} note={says}><Words>{name}</Words></MenuItem>)}
          </MenuSection>
        </Menu>}
        <Button size="small" look="quiet" isDisabled={isSending} onPress={onCancel}>Cancel</Button>
        <Button size="small" look="primary" icon="send" keys="⌘ Enter" isPending={isSending} isDisabled={isEmpty} off={off} onPress={onSend}>Send</Button>
      </footer>
      <small><Words>{`${its ? `${its.says} ` : ''}The note stays with these lines when they move.`}</Words></small>
    </section>
  )
}

const bare = (text: string) => linesOf(text).map((line) => line.trimEnd()).join('\n')
const whole = (text: string) => text === '' ? '' : `${bare(text)}\n`

/** What became of the lines since the note was written, if they are others now. */
export function Became({ note, now }: { note: CodeNote; now: string }) {
  const [isShown, show] = useState(false)
  const { lines: was } = note.pin.lines.quote
  // How a line ends is no change here: the note keeps its lines without their ends.
  const { rows } = useMemo(() => compare(whole(was), named(whole(now)), false), [was, now])
  if (bare(was) === bare(now)) return null
  return (
    <div className="code-became">
      <div>
        <Icon name="file" size={15} color="mut" />
        <span>{note.found === 'lost' ? 'These lines are gone' : 'These lines have changed since your note'}</span>
        <Button look="text" size="small" onPress={() => { show(!isShown) }}>{isShown ? 'Hide the change' : 'Show the change'}</Button>
      </div>
      {isShown && (
        <div className="code-quoted" role="region" aria-label="What changed since the note" tabIndex={0}>
          {/* Their numbers would be those of the piece, and not of the file. */}
          {rows.map(({ id, left }) => left && <Cell key={id} line={left} side="none" color writer={undefined} />)}
        </div>
      )}
    </div>
  )
}

const isSame = (one: QuotedCode, other: QuotedCode | undefined) => other !== undefined && bare(one.lines) === bare(other.lines) && one.above === other.above && one.below === other.below

/** What a card says of a place that was guessed. If the owner has said yes to these very lines, asking again
    is no use: they stand in the file more than once. */
function guessOf({ now, pin: { lines: { quote, seen } } }: CodeNote): { now: QuotedCode | undefined; asks: boolean; says: string } {
  if (!now) return { now, asks: false, says: 'These lines look different now, so this may be the wrong place.' }
  if (isSame(now, seen)) return { now, asks: false, says: 'These lines are in the file more than once, so this may be the wrong place.' }
  return { now, asks: true, says: `${bare(now.lines) === bare(quote.lines) ? 'These lines may have moved.' : 'These lines look different now.'} Is this still the right place?` }
}

/** The lines of a note that is open without its file. */
export function AsWritten({ note }: { note: CodeNote }) {
  return (
    <div className="code-lost">
      <span>The lines as they looked when the note was written</span>
      <pre tabIndex={0} role="region" aria-label="The lines as they were"><Words>{note.pin.lines.quote.lines}</Words></pre>
    </div>
  )
}

/** All notes on the code of the issue. */
export function NotesAside({ notes, isLoading = false, problem: why, open, onOpen, onRight, onPlace, onClose, stateOf, off }: {
  notes: readonly CodeNote[]
  isLoading?: boolean
  problem?: string | undefined
  open: number | null
  onOpen: (note: CodeNote) => void
  /** The place that was guessed is the right one: these lines, as the card shows them. */
  onRight: (note: CodeNote, now: QuotedCode) => void
  /** The owner wants to show the right one. */
  onPlace: (note: CodeNote) => void
  onClose: () => void
  stateOf: (note: CodeNote) => { isSending: boolean; problem?: string }
  off: string | undefined
}) {
  const list = useNextLine()
  const code = useRef<Element>(null)
  const aside = useGoesAway<HTMLElement>(() => code.current?.querySelector<HTMLElement>('[data-lists-notes]'))
  useLayoutEffect(() => { code.current = aside.current?.closest('.code') ?? null }, [aside])
  const settled = notes.filter(({ state }) => state === 'settled')
  const [all, showAll] = useState(false)
  const shown = all ? [...notes.filter((note) => !settled.includes(note)), ...settled] : notes.filter((note) => !settled.includes(note))
  return (
    <aside className="code-aside" aria-label="Notes" ref={aside} tabIndex={-1}>
      <header>
        <h2>{countOf(notes.length - settled.length)}</h2>
        <IconButton icon="close" label="Close notes" size={28} iconSize={14} onPress={onClose} />
      </header>
      <ul className="code-cards" ref={list} tabIndex={-1} aria-label="Notes on the code">
        {isLoading && <li><p className="note-far" role="status">Loading notes…</p></li>}
        {why !== undefined && <li><Problem>{why}</Problem></li>}
        {shown.length === 0 && !isLoading && why === undefined && <li><p className="note-far">No open notes. Mark some lines and press N to write one.</p></li>}
        {shown.map((note) => {
          const { says, color } = standing(note)
          const { found, state } = note
          const { isSending, problem } = stateOf(note)
          const guess = state !== 'settled' && found === 'guess' ? guessOf(note) : undefined
          return (
            <li key={note.id} data-key={note.id} tabIndex={-1} className="code-card" data-now={note.id === open || undefined}>
              <div><span><Words>{found === 'lost' ? asOneLine(nameOf(note.pin.lines.path)) : whereOf(note)}</Words></span><strong data-color={color}>{says}</strong></div>
              <Button look="text" label={`Open note ${String(note.id)}: ${note.body}`} onPress={() => { onOpen(note) }}><span className="note-first"><Words>{note.body}</Words></span></Button>
              {state !== 'settled' && found === 'lost' && (
                <>
                  <pre tabIndex={0} role="region" aria-label="The lines as they were"><Words>{note.pin.lines.quote.lines}</Words></pre>
                  <p>This is how they looked. The note stays here until you resolve it.</p>
                </>
              )}
              {guess && (
                <>
                  {guess.now && <pre tabIndex={0} role="region" aria-label="The lines as they are now" data-is="now"><Words>{guess.now.lines}</Words></pre>}
                  <p>{guess.says}</p>
                </>
              )}
              {state !== 'settled' && found !== 'sure' && (
                // It goes once the place is right, and the note itself stays.
                <WhileHere className="code-card-acts" returnTo={(card) => card.querySelector('button')}>
                  {guess?.asks && guess.now && <Button size="small" isPending={isSending} off={off} onPress={() => { if (guess.now) onRight(note, guess.now) }}>Yes</Button>}
                  <Button size="small" off={off} onPress={() => { onPlace(note) }}>{guess?.asks ? 'No, I’ll show you' : 'Choose other lines'}</Button>
                </WhileHere>
              )}
              <Problem>{problem}</Problem>
            </li>
          )
        })}
        {settled.length > 0 && <li><Button look="text" size="small" onPress={() => { showAll(!all) }}>{all ? 'Hide resolved notes' : `Show resolved notes (${String(settled.length)})`}</Button></li>}
      </ul>
    </aside>
  )
}

export const countOf = (count: number) => count === 0 ? 'Notes' : `${String(count)} ${count === 1 ? 'note' : 'notes'}`
