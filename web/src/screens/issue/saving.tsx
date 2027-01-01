import { createContext, use, useRef, type ReactNode, type RefObject } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { useGoesAway } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { AllOff, StillWrites } from '../../parts/off.tsx'
import { freeLine, newLineOf, sentFrom, type Place, type Writing } from './props.ts'

/** What a note says. */
type Says = { state: 'saving' | 'saved' } | { state: 'only_here'; says?: string } | { state: 'refused'; says: string }

/** What a draft says of itself while nothing was sent: where its words are. */
function draftOnly({ states }: Writing, place: Place): Says {
  const kept = states?.[place]
  if (kept?.state === 'only_here' || kept?.state === 'refused') return { state: 'only_here', says: kept.says }
  if (kept) return { state: 'only_here', says: 'Changes haven’t been saved yet. Your text is in a draft.' }
  return { state: 'only_here' }
}

/** What there is to say about a place. A draft that nobody speaks of isn't saved. While
    somebody is writing there, that is nothing to speak of yet. */
function savingOf(writing: Writing, place: Place, isWriting: boolean): Says | undefined {
  const { saving: { [place]: now }, drafts: { [place]: draft } } = writing
  // "Saved" was about the words before these.
  if (now && !(now.state === 'saved' && draft)) return now
  return draft && !isWriting ? draftOnly(writing, place) : undefined
}

interface NoteProps {
  place: Place
  writing: Writing
  /** Somebody is writing there now. Then a draft is nothing to speak of yet. */
  isWriting?: boolean
  /** What was written for this place shows somewhere else on the page now, because somebody
      else did here what the words were for. A no to those words is over then, and nothing is
      said of it: "Try again" would write over what is there now. */
  isElsewhere?: boolean
  /** Saves what is only here. Without it the server gets it by itself. */
  onSave?: (() => void) | undefined
  /** "Try again" does this, where words can have changed since: it sends what stands there
      now. Without it the same is sent once more. */
  onAgain?: (() => void) | undefined
  /** Opens the field again, where it isn't on the page: "Go on writing". */
  onGoOn?: (() => void) | undefined
}

/** Says how far a change has come, right below it. Nothing that isn't saved is ever quiet. */
export function SavingNote({ place, writing, isWriting = false, isElsewhere = false, onSave, onAgain, onGoOn }: NoteProps) {
  const off = use(AllOff)
  const isOver = isElsewhere && writing.saving[place]?.state === 'refused' && sentFrom(writing, place) !== null
  const now = isOver ? undefined : savingOf(writing, place, isWriting)
  const isMine = writing.drafts[place] !== undefined
  const note = useRef<HTMLDivElement>(null)
  // The place for the words is always there, or VoiceOver wouldn't read them when they come.
  return (
    <div ref={note} className="issue-saving" role="status" data-state={now?.state}>
      {now?.state === 'saving' && <span>Saving…</span>}
      {now?.state === 'saved' && (
        <span>
          <Icon name="check" size={14} />
          Saved
        </span>
      )}
      {now?.state === 'only_here' && (
        <>
          <span>
            <Icon name="mac" size={14} />
            <Words>{now.says ?? 'Unsaved changes are only in this window.'}</Words>
          </span>
          {isMine && !isWriting && (
            <Acts at={note}>
              {onGoOn && (
                <StillWrites>
                  <Button look="text" onPress={onGoOn}>
                    Resume draft
                  </Button>
                </StillWrites>
              )}
              {onSave && off === undefined && (
                <Button look="text" onPress={onSave}>
                  Save
                </Button>
              )}
              <Drop place={place} writing={writing} />
            </Acts>
          )}
        </>
      )}
      {now?.state === 'refused' && (
        <>
          <span>
            <Icon name="blocked" size={14} />
            <span>
              Not saved. <Words>{now.says}</Words>
            </span>
          </span>
          <Acts at={note}>
            <Button
              look="text"
              onPress={() => {
                if (onAgain) onAgain()
                else writing.onAgain(place)
              }}
            >
              Try again
            </Button>
            {/* If no words were sent, those that stand there are none of what was refused. */}
            {sentFrom(writing, place) === null ? <GiveUp place={place} writing={writing} /> : <Drop place={place} writing={writing} />}
          </Acts>
        </>
      )}
    </div>
  )
}

/** What throws the draft of a place away, with an Undo: one for the whole page. */
export const ThrowAway = createContext<(place: Place) => void>(() => undefined)

/** What goes between two texts that come back to the same place. */
export function between(place: string): string {
  if (place === 'touches') return '\n'
  // These are one line each. A new line never comes back to the place of another one.
  return place === 'title' || place === 'web link' || place === 'link title' || /^(line|own) /.test(place) ? ' ' : '\n\n'
}

/** Where a text goes that comes back, if its place is for one thing only: each new line of
    "Done means" is a line of its own, and never a part of another one. So it goes to its own
    place, or to the next one that is free. `taken`: places that others came back to just now. */
export function placeAgain(writing: Writing, place: Place, taken: readonly Place[]): Place | null {
  if (newLineOf(place) === null) return null
  const isFree = !taken.includes(place) && !writing.drafts[place] && !writing.saving[place]
  return isFree ? place : freeLine(writing, (one) => taken.includes(one))
}

/** Nothing is written in a field any more, or just what stood there before. Then a no from the
    server is about nothing either: there is nothing to try again. */
export function forget(writing: Writing, place: Place) {
  writing.throwAway(place)
  if (writing.saving[place]?.state === 'refused') writing.onLeave(place)
}

interface ActProps {
  place: Place
  writing: Writing
}

/** Gives up what was refused, and nothing else. */
function GiveUp({ place, writing }: ActProps) {
  return (
    <Button
      look="text"
      onPress={() => {
        writing.onLeave(place)
      }}
    >
      Leave it as it was
    </Button>
  )
}

function Drop({ place, writing }: ActProps) {
  const throwAway = use(ThrowAway)
  if (!writing.drafts[place]) return <GiveUp place={place} writing={writing} />
  return (
    <Button
      look="text"
      onPress={() => {
        throwAway(place)
        writing.onLeave(place)
      }}
    >
      Discard my draft
    </Button>
  )
}

/** What is next to a note: the button or the field that it speaks of. */
function beside(note: HTMLElement | null) {
  return note?.parentElement?.querySelector<HTMLElement>(':scope > :not(.issue-saving) :is(button, a[href], input, textarea):not(:disabled), :scope > :is(button, a[href]):not(:disabled)') ?? null
}

/** The buttons of a note. They go once one of them is pressed, and the focus goes to what the
    note speaks of. */
function Acts({ at, children }: { at: RefObject<HTMLDivElement | null>; children: ReactNode }) {
  const box = useGoesAway<HTMLSpanElement>(() => beside(at.current))
  return (
    <span ref={box} className="issue-goes">
      {children}
    </span>
  )
}
