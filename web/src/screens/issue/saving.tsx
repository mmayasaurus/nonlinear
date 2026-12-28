import { use, useRef, type ReactNode, type RefObject } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import type { Draft } from '../../parts/drafts.ts'
import { useGoesAway } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { AllOff } from '../../parts/off.tsx'
import { toast } from '../../parts/toast.tsx'
import type { Place, Saving, Writing } from './props.ts'

/** What a draft says of itself while nothing was sent: where its words are. */
function draftOnly({ states }: Writing, place: Place): Saving {
  const kept = states?.[place]
  if (kept?.state === 'only_here' || kept?.state === 'refused') return { state: 'only_here', says: kept.says }
  if (kept) return { state: 'only_here', says: 'Not saved yet. Your words are kept as a draft.' }
  return { state: 'only_here' }
}

/** What there is to say about a place. A draft that nobody speaks of isn't saved. */
export function savingOf(writing: Writing, place: Place): Saving | undefined {
  return writing.saving[place] ?? (writing.drafts[place] ? draftOnly(writing, place) : undefined)
}

interface NoteProps {
  place: Place
  writing: Writing
  /** Somebody is writing there now. Then a draft is nothing to speak of yet. */
  isWriting?: boolean
  /** Saves what is only here. Without it the server gets it by itself. */
  onSave?: (() => void) | undefined
  /** "Try again" does this, where the words can have changed since. Else the same is sent. */
  onAgain?: (() => void) | undefined
  /** Opens the field again, where it isn't on the page: "Go on writing". */
  onGoOn?: (() => void) | undefined
}

/** Says how far a change has come, right below it. Nothing that isn't saved is ever quiet. */
export function SavingNote({ place, writing, isWriting = false, onSave, onAgain, onGoOn }: NoteProps) {
  const off = use(AllOff)
  const now = isWriting ? writing.saving[place] : savingOf(writing, place)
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
            <Words>{now.says ?? 'Not saved yet. It is only in this window.'}</Words>
          </span>
          {isMine && !isWriting && (
            <Acts at={note}>
              {onGoOn && (
                <Button look="text" onPress={onGoOn}>
                  Go on writing
                </Button>
              )}
              {onSave && off === undefined && (
                <Button look="text" onPress={onSave}>
                  Save it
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
            <Drop place={place} writing={writing} />
          </Acts>
        </>
      )}
    </div>
  )
}

/** What was thrown away since the message about it came up, and what takes that message away. */
let thrown: { texts: readonly { place: Place; draft: Draft; writing: Writing }[]; close?: () => void } = { texts: [] }

/** The Undo goes with the page: from another issue nobody sees what it would write over. */
export function forgetThrown() {
  thrown.close?.()
}

/** One press throws a draft away, and the message at the bottom has the way back. Several of
    them are one message with one Undo: these words are nowhere else, so that message is never
    pushed out, and there may only be one of it. */
function throwAway(writing: Writing, place: Place) {
  const draft = writing.drafts[place]
  writing.throwAway(place)
  writing.onLeave(place)
  if (!draft || draft.text.trim() === '') return
  const texts = [...thrown.texts, { place, draft, writing }]
  const mine: typeof thrown = { texts }
  const { close } = thrown
  // Before the old message goes, which would begin anew otherwise.
  thrown = mine
  close?.()
  mine.close = toast({
    text: texts.length === 1 ? 'Your words were thrown away' : `${String(texts.length)} texts were thrown away`,
    action: {
      name: 'Undo that',
      icon: 'undo',
      onPress: () => {
        for (const one of texts) one.writing.writeOver(one.place, one.draft.text, one.draft.from)
      },
    },
    onlyWayBack: true,
    onGone: () => {
      if (thrown === mine) thrown = { texts: [] }
    },
  })
}

function Drop({ place, writing }: { place: Place; writing: Writing }) {
  return (
    <Button
      look="text"
      onPress={() => {
        throwAway(writing, place)
      }}
    >
      {writing.drafts[place] ? 'Throw mine away' : 'Leave it as it was'}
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
