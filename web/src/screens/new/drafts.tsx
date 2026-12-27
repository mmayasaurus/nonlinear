import { useState } from 'react'
import { Button as Pressed } from 'react-aria-components/Button'
import { Icon } from '../../icons/icon.tsx'
import { Ago, useClock, When } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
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
  /** It goes at once, and not to the trash. If it is the one that is being written, an empty one
      comes in its place. */
  onThrowAway: (id: string) => void
  /** For as long as the word about it shows. */
  onPutBack: (id: string) => void
  /** What it says while there is no other one. */
  alone: string
}

/** What was written and not filed yet. */
export function Drafts({ now, drafts, onOpen, onThrowAway, onPutBack, alone }: DraftsProps) {
  const [isOpen, setIsOpen] = useState(false)
  // While it is open, what it hangs on has to stay.
  if (!isOpen && drafts.every(({ id }) => id === now)) return alone
  return (
    <Popup
      label="Drafts"
      width={372}
      isOpen={isOpen}
      onOpenChange={setIsOpen}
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
          <h3>Kept for later</h3>
          {drafts.length === 0 && <p>No draft is left.</p>}
          <ul>
            {drafts.map((one) => (
              <li key={one.id} aria-current={one.id === now || undefined}>
                <Pressed
                  className="drafts-open"
                  onPress={() => {
                    close()
                    if (one.id !== now) onOpen(one.id)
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
                  onPress={({ target }) => {
                    // This line goes at once. The keyboard goes on with the one beside it, or
                    // the next Esc would go nowhere.
                    const line = target.closest('li')
                    const beside = line?.nextElementSibling ?? line?.previousElementSibling
                    beside?.querySelector<HTMLElement>('.drafts-open')?.focus()
                    onThrowAway(one.id)
                    toast({
                      text: 'The draft is thrown away',
                      note: nameOf(one),
                      icon: 'trash',
                      action: {
                        name: 'Put it back',
                        icon: 'undo',
                        onPress: () => {
                          onPutBack(one.id)
                        },
                      },
                    })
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

function nameOf({ title, lost }: DraftLine): string {
  if (lost) return `Your text for ${lost.issue}`
  return title.trim() || 'No title yet'
}

function Note({ draft: { savedAt, lost, project, title, begins }, isNow }: { draft: DraftLine; isNow: boolean }) {
  const isFresh = useClock((at) => at - savedAt < 60_000)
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
