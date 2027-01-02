import { useState } from 'react'
import { Ago, useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { Field } from '../../parts/field.tsx'
import { TextLink } from '../../parts/link.tsx'
import { Words } from '../../parts/long-words.tsx'
import type { People } from '../../parts/notes/notes.tsx'
import { howFar, type CanvasNote } from '../../parts/notes/said.ts'
import { Popup } from '../../parts/popup.tsx'
import type { CanvasChange } from '../../wire/CanvasChange.ts'
import type { CanvasThing } from '../../wire/CanvasThing.ts'
import type { ScreenMark } from '../../wire/ScreenMark.ts'
import { copyLater } from '../copying.ts'
import { Problem, useSending } from '../panes/sending.tsx'
import { addressOf } from '../shell/screen.ts'
import { askedFor } from './said.ts'
import { AskWhom, type Askable } from './talk.tsx'

// A screen that somebody was asked for: who, when, whether they know, and how it goes on if nothing comes.

/** As in the core: after this long anybody may fill the screen. */
const LONG = 24 * 60 * 60_000

/** How it stands with a screen that is still empty. `isOver`: nobody makes it by itself anymore. */
export function standing({ waits_for: who, since, ended }: ScreenMark, crew: People['crew'], now: number): { says: string; why: string | null; isOver: boolean } {
  if (ended) return { says: ended.by === 'owner' ? 'You stopped waiting' : `${ended.who} can’t make this`, why: ended.why, isOver: true }
  if (who === null) return { says: 'Nobody is making this', why: null, isOver: true }
  if (!crew.some(({ name }) => name === who)) return { says: 'Nobody is making this', why: `${who} isn’t in the crew anymore.`, isOver: true }
  if (since !== undefined && now - since >= LONG) return { says: `No screen from ${who} yet`, why: `${who} was asked more than a day ago. Now any agent can make it.`, isOver: true }
  return { says: `Waiting for ${who}`, why: null, isOver: false }
}

/** The same, and it goes on with the clock. */
function useStanding(mark: ScreenMark, crew: People['crew']) {
  return JSON.parse(useClock((now) => JSON.stringify(standing(mark, crew, now)))) as ReturnType<typeof standing>
}
export function WaitSays({ mark, people }: { mark: ScreenMark; people: People }) {
  return <Words>{useStanding(mark, people.crew).says}</Words>
}

/** The note that asked for it: the last one. */
const requestOf = (thing: CanvasThing, notes: readonly CanvasNote[], changes: readonly CanvasChange[]) =>
  notes.findLast((note) => note.pin.canvas.spot.on.some(({ thing: n }) => n === thing.n) && askedFor(note, changes))

export function Waits({ thing, name, mark, notes, changes, people, askable, onRemind, onInstead, onStop, off }: {
  thing: CanvasThing
  name: string
  mark: ScreenMark
  notes: readonly CanvasNote[]
  changes: readonly CanvasChange[]
  people: People
  askable: readonly Askable[]
  onRemind: (note: number) => Promise<unknown>
  onInstead: (thing: number, who: string) => Promise<unknown>
  onStop: (thing: number, why: string) => Promise<unknown>
  off: string | undefined
}) {
  const { says, why, isOver } = useStanding(mark, people.crew)
  const note = requestOf(thing, notes, changes)
  const answer = note?.replies.findLast(({ author }) => author !== 'owner')
  const [reason, setReason] = useState('')
  const [who, setWho] = useState<string | null>(null)
  const { send, stateOf } = useSending()
  const { isSending, problem } = stateOf('wait')
  const others = askable.filter((one) => isOver || one.name !== mark.waits_for)
  return (
    <Popup
      label={`${name}: ${says}`}
      width={340}
      side="bottom start"
      button={<Button size="small" look={isOver ? 'secondary' : 'quiet'} label={`${says}. What now with ${name}?`}>{isOver ? 'What now?' : 'Details'}</Button>}
    >
      {(close) => (
        <div className="canvas-form canvas-wait" inert={isSending}>
          <div>
            <h3><Words>{says}</Words></h3>
            {why !== null && <p><Words>{why}</Words></p>}
            {mark.since !== undefined && <p className="canvas-form-says">Asked <Ago at={mark.since} />{!isOver && note && <>. <Words>{howFar(note).says}</Words></>}</p>}
          </div>
          {note && <blockquote><Words>{note.body}</Words></blockquote>}
          {answer && <p><strong><Words>{answer.author}</Words></strong> <Words>{answer.body}</Words></p>}
          {!note ? <p>The first request is gone. Remove this screen and ask for a new version.</p> : others.length > 0
            ? (
              <div className="canvas-small-row">
                <AskWhom label="Ask another agent" askable={others} value={who} onChange={setWho} people={people} />
                <Button size="small" isDisabled={who === null} off={off} onPress={() => { if (who !== null) send('wait', async () => { await onInstead(thing.n, who) }, close) }}>Ask</Button>
              </div>
            )
            : <p>There is nobody else to ask. <TextLink href={addressOf('/crew/:page?', {})}>Crew and accounts</TextLink></p>}
          <div className="canvas-small-row">
            {!isOver && note && <Button size="small" off={off} onPress={() => { send('wait', async () => { await onRemind(note.id) }, close) }}>Remind {mark.waits_for}</Button>}
            {note && <Button size="small" icon="docs" onPress={() => { copyLater('the request', Promise.resolve(note.body)) }}>Copy request</Button>}
          </div>
          {mark.waits_for !== null && (
            <div className="canvas-wait-stop">
              <Field label="Why do you stop waiting?" look="medium" value={reason} onChange={setReason} />
              <Button size="small" isDisabled={reason.trim() === ''} off={off} onPress={() => { send('wait', async () => { await onStop(thing.n, reason.trim()) }, close) }}>Stop waiting</Button>
            </div>
          )}
          <Problem>{problem}</Problem>
        </div>
      )}
    </Popup>
  )
}
