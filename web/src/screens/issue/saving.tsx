import { use } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import { AllOff } from '../../parts/off.tsx'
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
  // The place for the words is always there, or VoiceOver wouldn't read them when they come.
  return (
    <div className="issue-saving" role="status" data-state={now?.state}>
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
            <>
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
            </>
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
        </>
      )}
    </div>
  )
}

function Drop({ place, writing }: { place: Place; writing: Writing }) {
  return (
    <Button
      look="text"
      onPress={() => {
        writing.throwAway(place)
        writing.onLeave(place)
      }}
    >
      {writing.drafts[place] ? 'Throw mine away' : 'Leave it as it was'}
    </Button>
  )
}
