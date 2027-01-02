import { useState } from 'react'
import { Portrait } from '../../icons/portraits.tsx'
import { Ago } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { useGoesAway, useSentIt, type ReturnTo } from '../../parts/hanging.ts'
import { few } from '../../parts/listed.ts'
import { Words } from '../../parts/long-words.tsx'
import { toast } from '../../parts/toast.tsx'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import type { PageChange, TakenBack } from './made-of.ts'
import { Quietly, Strip } from './panel.tsx'
import { placesInWords, whoIs } from './words.ts'

interface ChangeStripProps {
  change: PageChange
  face: string | null
  isShown: boolean
  /** Nothing if the marks can't be shown now. */
  onShow: ((isShown: boolean) => void) | undefined
  /** Goes to the next marked place. */
  onNext?: (() => void) | undefined
  /** Says that they know all of it. */
  onRead?: (() => void) | undefined
  /** Nothing as long as what it would take back isn't in sight. */
  onTakeBack: ((version: number) => Promise<TakenBack>) | undefined
  /** Somebody here has words in the page that the server doesn't have. */
  isWritten: boolean
  /** Somebody is writing in the text below. */
  isWriting: boolean
  returnTo: ReturnTo
  /** Why there is nothing to take back. */
  noUndo?: string | undefined
  off?: string | undefined
}

/** One quiet line above the text: who has just changed something in it, with one press that takes
    it back. What it sends names the version, so a change that comes meanwhile stays. */
export function ChangeStrip({ change: { by, at, version, places, people = [by], readAt, isRead = false }, face, isShown, onShow, onNext, onRead, onTakeBack, isWritten, isWriting, returnTo, noUndo, off }: ChangeStripProps) {
  const names = few(people.map(whoIs))
  // Each save in a marked place makes it unread, and a moment later it is read again. One button less
  // can take a line from the strip, and the text below would move away under the pointer. So while
  // somebody writes, the button stays as it is until somebody else changes something, or until they
  // show or hide the changes themselves.
  const isUnread = onRead !== undefined && !isRead
  const [line, setLine] = useState({ at, isUnread, isShown })
  const isOld = line.at !== at || line.isUnread !== isUnread || line.isShown !== isShown
  if (isOld && (!isWriting || at > line.at || line.isShown !== isShown)) setLine({ at, isUnread, isShown })
  const { send, stateOf } = useSending()
  /** The version that the server has taken back. The page can be there a moment later. */
  const [taken, setTaken] = useState<number | null>(null)
  const { isSending, problem } = stateOf(String(version))
  const { sent, taken: wasTaken, isOwn } = useSentIt(isSending)
  const box = useGoesAway<HTMLDivElement>(returnTo, isOwn)
  return (
    <div ref={box} className="docs-changed">
      <Strip
        lead={<Portrait name={by} face={face} size={22} silent />}
        acts={
          <>
            {isShown && onNext && places.length > 1 && <Button look="text" again onPress={onNext}>Next change</Button>}
            {onShow && (
              <Button
                look="text"
                again
                onPress={() => {
                  onShow(!isShown)
                }}
              >
                {isShown ? 'Hide changes' : 'Show changes'}
              </Button>
            )}
            {onRead && line.isUnread && <Quietly><Button look="text" off={off} onPress={onRead}>Mark as read</Button></Quietly>}
            {onTakeBack && <Quietly>
              <Button
                look="text"
                off={off ?? noUndo}
                isPending={isSending || taken === version}
                onPress={() => {
                  sent()
                  let stayed = 0
                  const takeBack = async () => {
                    ;({ stayed } = await onTakeBack(version))
                  }
                  send(String(version), takeBack, () => {
                    wasTaken()
                    setTaken(version)
                    const note = [
                      stayed > 0 && `Skipped ${placesInWords(stayed)} with newer edits.`,
                      isWritten && 'Your unsaved text still includes the change.',
                    ].filter((one) => one !== false)
                    toast({ text: `Undid changes by ${names}`, icon: 'undo', ...(note.length > 0 && { note: note.join(' ') }) })
                  })
                }}
              >
                Undo
              </Button>
            </Quietly>}
          </>
        }
      >
        <strong><Words>{`${names} changed ${placesInWords(places.length)}`}</Words></strong>
        {people.length > 1 && readAt !== undefined ? <> since you last read this page <Ago at={readAt} />.</> : <>, <Ago at={at} />.</>}
      </Strip>
      {problem !== undefined && <Refused what="Nothing was undone.">{problem}</Refused>}
      {isShown && (
        <p className="docs-strip-key">
          <mark className="changed-new">Marked</mark> is new. <del className="changed-gone">Crossed out</del> is gone.
        </p>
      )}
    </div>
  )
}
