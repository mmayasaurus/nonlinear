import { use } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { Words } from '../../parts/long-words.tsx'
import { AllOff } from '../../parts/off.tsx'
import type { Place, Saving, Writing } from './props.ts'

const ONLY_HERE = 'Not saved yet. It is only in this window.'

/** What there is to say about a place. A draft that nobody speaks of isn't saved. */
export function savingOf({ saving, drafts }: Writing, place: Place): Saving | undefined {
  return saving[place] ?? (drafts[place] ? { state: 'only_here' } : undefined)
}

interface NoteProps {
  place: Place
  writing: Writing
  /** Somebody is writing there now. Then a draft is nothing to speak of yet. */
  isWriting?: boolean
  /** Saves what is only here. Without it the server gets it by itself. */
  onSave?: (() => void) | undefined
}

/** Says how far a change has come, right below it. Nothing that isn't saved is ever quiet. */
export function SavingNote({ place, writing, isWriting = false, onSave }: NoteProps) {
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
            <Words>{now.says ?? ONLY_HERE}</Words>
          </span>
          {isMine && !isWriting && (
            <>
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
              writing.onAgain(place)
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
        writing.onDrop(place)
      }}
    >
      {writing.drafts[place] ? 'Throw mine away' : 'Leave it as it was'}
    </Button>
  )
}
