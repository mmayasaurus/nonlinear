import { useState, type ReactNode } from 'react'
import { Portrait } from '../../icons/portraits.tsx'
import { Ago } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { useGoesAway, useSentIt, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { toast } from '../../parts/toast.tsx'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import type { PageChange } from './made-of.ts'
import { placesInWords, whoIs } from './words.ts'

interface ChangeStripProps {
  change: PageChange
  face: string | null
  isShown: boolean
  /** Nothing if the marks can't be shown now. */
  onShow: ((isShown: boolean) => void) | undefined
  onTakeBack: (version: number) => Promise<void>
  returnTo: ReturnTo
  off?: string | undefined
}

/** One quiet line above the text: who has just changed something in it, with one press that takes
    it back. What it sends names the version, so a change that comes meanwhile stays. */
export function ChangeStrip({ change: { by, at, version, places }, face, isShown, onShow, onTakeBack, returnTo, off }: ChangeStripProps) {
  const { send, stateOf } = useSending()
  /** The version that the server has taken back. The page can be there a moment later. */
  const [taken, setTaken] = useState<number | null>(null)
  const { isSending, problem } = stateOf(String(version))
  const { sent, taken: wasTaken, isOwn } = useSentIt(isSending)
  const box = useGoesAway<HTMLDivElement>(returnTo, isOwn)
  const isOne = places.length === 1
  return (
    <div ref={box} className="docs-changed">
      <div className="docs-strip">
        <Portrait name={by} face={face} size={22} silent />
        <span className="docs-strip-says">
          <strong><Words>{`${whoIs(by)} changed ${placesInWords(places.length)}`}</Words></strong>, <Ago at={at} />.
        </span>
        <span className="docs-strip-acts">
          {onShow && (
            <Button
              look="text"
              again
              onPress={() => {
                onShow(!isShown)
              }}
            >
              {isShown ? 'Hide the marks' : 'Show the marks'}
            </Button>
          )}
          <Quietly>
            <Button
              look="text"
              off={off}
              isPending={isSending || taken === version}
              onPress={() => {
                sent()
                send(String(version), () => onTakeBack(version), () => {
                  wasTaken()
                  setTaken(version)
                  toast({ text: `What ${whoIs(by)} changed was taken back`, icon: 'undo' })
                })
              }}
            >
              {isOne ? 'Take it back' : 'Take them back'}
            </Button>
          </Quietly>
        </span>
      </div>
      {problem !== undefined && <Refused what="Nothing was taken back.">{problem}</Refused>}
      {isShown && (
        <p className="docs-strip-key">
          <mark className="changed-new">Marked</mark> is new. <del className="changed-gone">Crossed out</del> is gone.
        </p>
      )}
    </div>
  )
}

/** The second thing to do about it, in muted words. */
function Quietly({ children }: { children: ReactNode }) {
  return <span className="docs-strip-second">{children}</span>
}
