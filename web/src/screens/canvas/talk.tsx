import { useLayoutEffect, useRef } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Ago } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import type { Drafting } from '../../parts/drafts.ts'
import { Empty } from '../../parts/empty.tsx'
import { Field } from '../../parts/field.tsx'
import { Words } from '../../parts/long-words.tsx'
import { Markdown } from '../../parts/markdown.tsx'
import { Face, type People } from '../../parts/notes/notes.tsx'
import { whoIs } from '../../parts/notes/said.ts'
import { Picker } from '../../parts/picker.tsx'
import type { CanvasChange } from '../../wire/CanvasChange.ts'
import type { CanvasNote } from '../../parts/notes/said.ts'
import { Problem } from '../panes/sending.tsx'
import { changeSaid } from './changes.tsx'
import { isWhole } from './marks.ts'

// Talking with the agents beside the canvas. Every message is a note or a reply to one, so an agent hears
// it the same way, wherever it runs. This only shows them in the order in which they were said.

export interface Askable {
  name: string
  portrait: string | null
  /** What it does now: "On shift". */
  says: string
}

/** Who can be asked. The one that was named, or else the first of those that are given here. */
export function AskWhom({ label, askable, value, onChange, people }: { label: string; askable: readonly Askable[]; value: string | null; onChange: (name: string) => void; people: People }) {
  return (
    <Picker
      label={label}
      none="Choose an agent"
      caret
      choices={askable.map(({ name, says }) => ({ id: name, name, icon: <Face who={name} people={people} size={20} />, note: says }))}
      value={value}
      onChange={onChange}
    />
  )
}

/** What was said, the oldest first, with what the agents drew meanwhile. */
function saidIn(notes: readonly CanvasNote[], changes: readonly CanvasChange[]) {
  const words = notes.flatMap((note) => [
    { key: `note ${String(note.id)}`, at: note.at, by: note.author, body: note.body, note },
    ...note.replies.map((reply) => ({ key: `reply ${String(reply.id)}`, at: reply.at, by: reply.author, body: reply.body, note })),
  ])
  const drew = changes.filter(({ by }) => by !== 'owner').map((change) => ({ key: `change ${String(change.n)}`, at: change.at, change }))
  // Long ago stays in "Notes" and "Changes".
  return [...words, ...drew].sort((one, other) => one.at - other.at).slice(-100)
}

/** The conversation that goes on without a spot: the newest one with this agent that isn't settled. */
export const goesOnIn = (notes: readonly CanvasNote[], who: string): CanvasNote | undefined =>
  notes.findLast(({ pin, state, for_who: to, author }) => isWhole(pin.canvas.spot.mark) && state !== 'settled' && (to === who || author === who))

export function Talk({ notes, isLoading, changes, people, askable, who, drafting, about, onAboutNothing, whereOf, onOpenNote, onTakeBack, onSend, isSending, problem, off }: {
  /** `undefined`: they aren't there yet, or couldn't be loaded. */
  notes: readonly CanvasNote[] | undefined
  isLoading: boolean
  changes: readonly CanvasChange[]
  people: People
  askable: readonly Askable[]
  /** Whom the next message is for. */
  who: string | null
  drafting: Drafting
  /** What is selected on the drawing: it goes along. */
  about: string | null
  onAboutNothing: () => void
  whereOf: (note: CanvasNote) => string
  onOpenNote: (id: number) => void
  onTakeBack: (change: CanvasChange) => void
  onSend: (text: string) => void
  isSending: boolean
  problem: string | undefined
  off: string | undefined
}) {
  const said = saidIn(notes ?? [], changes)
  const list = useRef<HTMLOListElement>(null)
  const last = said.at(-1)?.key
  useLayoutEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight }) }, [last])
  const text = drafting.drafts['talk']?.text ?? ''
  const isEmpty = text.trim() === ''
  const gone = new Set(changes.flatMap(({ undoes }) => (undoes === null ? [] : [undoes])))
  const its = askable.find(({ name }) => name === who)
  const field = useRef<HTMLInputElement & HTMLTextAreaElement>(null)
  const send = () => {
    if (isEmpty || isSending || who === null || off !== undefined) return
    // The button is off as soon as the words are gone, and couldn't keep the focus.
    field.current?.focus()
    onSend(text)
  }
  return (
    <div className="canvas-talk">
      {said.length === 0
        ? notes
          ? <Empty title="Talk about this canvas">Describe what you want to see. Your agent can reply here and draw on the canvas.</Empty>
          : <p className="canvas-talk-loads" role="status">{isLoading && 'Loading messages…'}</p>
        : (
          <ol className="canvas-talk-said" ref={list} tabIndex={0} aria-label="Conversation">
            {said.map((one) => 'change' in one
              ? (
                <li key={one.key} className="canvas-talk-drew">
                  <Icon name="shape" size={15} color="mut" />
                  <span><Words>{`${one.change.by}: ${changeSaid(one.change, changes)}`}</Words></span>
                  {one.change.undoes === null && !one.change.stays && !gone.has(one.change.n) && <Button look="text" size="small" off={off} label={`Undo ${changeSaid(one.change, changes)}`} onPress={() => { onTakeBack(one.change) }}>Undo</Button>}
                </li>
              )
              : (
                <li key={one.key} data-own={one.by === 'owner' || undefined}>
                  {one.by !== 'owner' && <Face who={one.by} people={people} size={24} />}
                  <div>
                    <p className="note-by"><strong><Words>{whoIs(one.by)}</Words></strong> <span><Ago at={one.at} short /></span></p>
                    {!isWhole(one.note.pin.canvas.spot.mark) && <Button look="text" size="small" icon="point" label={`Open note ${String(one.note.id)}, ${whereOf(one.note)}`} onPress={() => { onOpenNote(one.note.id) }}>{`Note ${String(one.note.id)}, ${whereOf(one.note)}`}</Button>}
                    <Markdown text={one.body} />
                  </div>
                </li>
              ))}
          </ol>
        )}
      <form className="canvas-talk-write" onSubmit={(event) => { event.preventDefault(); send() }}>
        {askable.length === 0
          ? <p>This team has no agents yet. Add one in Crew and accounts.</p>
          : (
            <>
              <div className="canvas-talk-to">
                <AskWhom label="Recipient" askable={askable} value={who} onChange={(name) => { drafting.write('talk for', name, undefined, 'choice') }} people={people} />
                {about !== null && (
                  <span className="canvas-about"><Icon name="point" size={14} /><span><Words>{about}</Words></span><IconButton icon="close" size={26} iconSize={11} label="Remove selection from message" onPress={onAboutNothing} /></span>
                )}
              </div>
              <Field
                label="Message"
                hideLabel
                placeholder={who === null ? 'Message' : `Message ${who}`}
                lines={2}
                inputRef={field}
                look="medium"
                value={text}
                onChange={(to) => { drafting.write('talk', to) }}
                onKeyDown={(event) => { if (event.key === 'Enter' && event.metaKey) { event.preventDefault(); send() } }}
                off={off}
              />
              <div className="canvas-talk-send">
                <p>{its && <Words>{its.says}</Words>}</p>
                <Button look="primary" size="small" keys="⌘ Enter" isDisabled={isEmpty || who === null} isPending={isSending} off={off} onPress={send}>Send</Button>
              </div>
            </>
          )}
        <Problem>{problem}</Problem>
      </form>
    </div>
  )
}
