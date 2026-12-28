import { useLayoutEffect, useRef, useState } from 'react'
import { Button as Pressed } from 'react-aria-components/Button'
import { Icon } from '../../icons/icon.tsx'
import { Ago, useClock, When } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import type { ReturnTo } from '../../parts/hanging.ts'
import { useNextLine } from '../../parts/lines.ts'
import { Words } from '../../parts/long-words.tsx'
import { Popup } from '../../parts/popup.tsx'
import { toast } from '../../parts/toast.tsx'
import type { DraftLine } from './draft.ts'

export interface DraftsProps {
  /** The one that is being written. */
  now: string
  /** All that are kept, this one too, the newest first. */
  drafts: readonly DraftLine[]
  /** One that is a text for an issue opens that issue, with both texts. */
  onOpen: (id: string) => void
  /** Another draft was opened, and the list is gone: the keyboard goes on in that draft. */
  onOpened: () => void
  /** It goes at once, and not to the trash. If it is the one that is being written, an empty one
      comes in its place. */
  onThrowAway: (id: string) => void
  /** For as long as the word about it shows. */
  onPutBack: (id: string) => void
  /** The word about these is gone, and they weren't put back. */
  onForget: (ids: string[]) => void
  /** Where the focus goes if the list goes while it is open: the server went away. */
  returnTo: ReturnTo
  /** What it says while there is no other one. */
  alone: string
}

/** What was written and not filed yet. */
export function Drafts({ now, drafts, onOpen, onOpened, onThrowAway, onPutBack, onForget, returnTo, alone }: DraftsProps) {
  const [isOpen, setIsOpen] = useState(false)
  // A line goes at once. The keyboard goes on with the one beside it, or the next Esc would
  // go nowhere.
  const list = useNextLine()
  /** Another draft was chosen here, and the list is about to go. */
  const isOther = useRef(false)
  /** What the one message about drafts that were thrown away is about, while it shows. */
  const thrown = useRef<Thrown>({ gone: [] })
  const throwAway = (one: DraftLine) => {
    onThrowAway(one.id)
    // One message for all of them, with one way back. Several would push each other out,
    // and a draft is nowhere else once its message is gone.
    const { gone: before, close } = thrown.current
    const gone = [...before, one]
    const mine: Thrown = { gone }
    // Before the old message goes, which would begin anew otherwise.
    thrown.current = mine
    close?.()
    let isBack = false
    mine.close = toast({
      text: gone.length === 1 ? 'The draft is thrown away' : `${String(gone.length)} drafts are thrown away`,
      note: gone.map(nameOf).join(', '),
      icon: 'trash',
      action: {
        name: gone.length === 1 ? 'Put it back' : 'Put them back',
        icon: 'undo',
        onPress: () => {
          isBack = true
          for (const { id } of gone) onPutBack(id)
        },
      },
      onlyWayBack: true,
      onGone: () => {
        if (thrown.current !== mine) return
        thrown.current = { gone: [] }
        // A message goes first, and only then does what its button is for.
        queueMicrotask(() => {
          if (!isBack) onForget(gone.map(({ id }) => id))
        })
      },
    })
  }
  // While it is open, what it hangs on has to stay.
  if (!isOpen && drafts.every(({ id }) => id === now)) return alone
  return (
    <Popup
      label="Drafts"
      width={372}
      isOpen={isOpen}
      onOpenChange={setIsOpen}
      returnTo={returnTo}
      button={
        <Button look="quiet" size="small">
          {drafts.length} {drafts.length === 1 ? 'draft' : 'drafts'}
          <span className="drafts-caret">
            <Icon name="chevron" size={13} />
          </span>
        </Button>
      }
    >
      {(close) => (
        <div className="drafts">
          <Leaving
            onGone={() => {
              if (isOther.current) onOpened()
              isOther.current = false
            }}
          />
          <h3>Kept for later</h3>
          {drafts.length === 0 && <p>No draft is left.</p>}
          <ul ref={list}>
            {drafts.map((one) => (
              <li key={one.id} data-key={one.id} tabIndex={-1} aria-label={nameOf(one)} aria-current={one.id === now || undefined}>
                <Pressed
                  className="drafts-open"
                  onPress={() => {
                    close()
                    if (one.id === now) return
                    // The text for an issue opens that issue, and not a draft.
                    isOther.current = one.lost === undefined
                    onOpen(one.id)
                  }}
                >
                  <strong>
                    <Words>{nameOf(one)}</Words>
                  </strong>
                  <span>
                    <Note draft={one} isNow={one.id === now} />
                  </span>
                </Pressed>
                <IconButton
                  icon="trash"
                  label={`Throw this draft away: ${nameOf(one)}`}
                  size={28}
                  onPress={() => {
                    throwAway(one)
                  }}
                />
              </li>
            ))}
          </ul>
        </div>
      )}
    </Popup>
  )
}

/** Says when the list has left the page. While it is there, it holds the focus. Right after
    that the focus would go back to the button, unless something else has it by then. */
function Leaving({ onGone }: { onGone: () => void }) {
  const gone = useRef(onGone)
  useLayoutEffect(() => {
    gone.current = onGone
  })
  useLayoutEffect(
    () => () => {
      queueMicrotask(() => {
        gone.current()
      })
    },
    [],
  )
  return null
}

interface Thrown {
  gone: readonly DraftLine[]
  close?: () => void
}

function nameOf({ title, lost }: DraftLine): string {
  if (lost) return `Your text for ${lost.issue}`
  return title.trim() || 'No title yet'
}

function Note({ draft: { savedAt, lost, refused, project, title, begins }, isNow }: { draft: DraftLine; isNow: boolean }) {
  const isFresh = useClock((at) => at - savedAt < 60_000)
  if (refused !== undefined) {
    return (
      <>
        It wasn’t filed: <Words>{refused}</Words>
      </>
    )
  }
  if (isNow) return <>This one, saved {isFresh ? 'just now' : <Ago at={savedAt} short />}</>
  if (lost) {
    return (
      <>
        <Ago at={savedAt} short />, when {lost.keptBy}’s was kept
      </>
    )
  }
  if (title.trim() === '' && begins) {
    return (
      <>
        <When at={savedAt} />: “<Words>{begins}</Words>”
      </>
    )
  }
  return (
    <>
      <When at={savedAt} />
      {project !== undefined && (
        <>
          , in <Words>{project}</Words>
        </>
      )}
    </>
  )
}
