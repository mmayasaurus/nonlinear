import { useState, type ReactNode } from 'react'
import { Icon } from '../../icons/icon.tsx'
import { Portrait } from '../../icons/portraits.tsx'
import { Ago, useClock } from '../../parts/ago.tsx'
import { Button } from '../../parts/button.tsx'
import { useGoesAway, useSentIt, type ReturnTo } from '../../parts/hanging.ts'
import { Words } from '../../parts/long-words.tsx'
import { Markdown, type Slot } from '../../parts/markdown.tsx'
import { toast } from '../../parts/toast.tsx'
import { useSending } from '../panes/sending.tsx'
import { Refused } from '../said/refused.tsx'
import type { PageLeftOut } from './made-of.ts'
import { Quietly, Strip } from './panel.tsx'
import { piecesInWords, whoIs } from './words.ts'

interface LeftOutStripProps {
  leftOut: PageLeftOut
  face: string | null
  /** Each ends once the server has done it. */
  onPutBack: () => Promise<void>
  onLeave: () => Promise<void>
  returnTo: ReturnTo
  off?: string | undefined
}

/** What was taken out, as the line above says it: "2 paragraphs", or lines of a file. */
const muchOf = ({ by, pieces }: PageLeftOut) =>
  by === 'outside' ? `${String(pieces.length)} of your lines` : piecesInWords(pieces.map(({ text }) => text))

/** The line above the text: somebody took out what the owner wrote, and one press puts it back.
    Whoever leaves it out can still do that right after: nothing that was written goes without a
    way back. */
export function LeftOutStrip({ leftOut, face, onPutBack, onLeave, returnTo, off }: LeftOutStripProps) {
  const { by, at, pieces } = leftOut
  const { send, stateOf } = useSending()
  const [back, leave] = [stateOf('back'), stateOf('leave')]
  const isSending = back.isSending || leave.isSending
  const { sent, taken, isOwn } = useSentIt(isSending)
  const [isDone, setDone] = useState(false)
  const box = useGoesAway<HTMLDivElement>(returnTo, isOwn)
  const isOne = pieces.length === 1
  const much = muchOf(leftOut)
  const isNew = useClock((now) => now - at < 60_000)
  const does = (which: 'back' | 'leave', what: () => Promise<void>, then: () => void) => {
    if (isSending) return
    sent()
    send(which, what, () => {
      taken()
      setDone(true)
      then()
    })
  }
  const putBack = () => {
    toast({ text: isOne ? 'It is back where it was' : 'They are back where they were', icon: 'undo' })
  }
  const problem = back.problem ?? leave.problem
  return (
    <div ref={box} className="docs-changed">
      <Strip
        lead={by === 'outside' ? <span className="docs-strip-icon"><Icon name="same" size={20} /></span> : <Portrait name={by} face={face} size={22} silent />}
        acts={
          <>
            <Button look="text" off={off} isPending={back.isSending || isDone} onPress={() => { does('back', onPutBack, putBack) }}>
              {isOne ? 'Put it back' : 'Put them back'}
            </Button>
            <Quietly>
              <Button
                look="text"
                off={off}
                isPending={leave.isSending || isDone}
                onPress={() => {
                  does('leave', onLeave, () => {
                    toast({
                      text: isOne ? 'It stays out' : 'They stay out',
                      note: 'What you wrote is still in the versions.',
                      icon: 'check',
                      action: {
                        name: isOne ? 'Put it back' : 'Put them back',
                        icon: 'undo',
                        onPress: () => {
                          onPutBack().then(putBack, (why: unknown) => {
                            toast({ text: 'Nothing was put back', note: why instanceof Error ? why.message : 'Try again in a moment.', wrong: true, stays: true })
                          })
                        },
                      },
                    })
                  })
                }}
              >
                {isOne ? 'Leave it out' : 'Leave them out'}
              </Button>
            </Quietly>
          </>
        }
      >
        <strong><Words>{`${whoIs(by)} took out ${much}`}</Words></strong>, {isNew ? 'just now' : <Ago at={at} />}.
      </Strip>
      {problem !== undefined && <Refused what="Nothing was changed.">{problem}</Refused>}
    </div>
  )
}

/** Where it stood in the text: what the owner wrote, with an edge that is no edge of the page. */
export function leftOutSlots({ by, pieces }: PageLeftOut): Slot[] {
  // Those that stood together stand in one box.
  const lines = [...new Set(pieces.map(({ line }) => line))]
  return lines.map((line) => {
    const its = pieces.filter((piece) => piece.line === line)
    return { key: `out-${String(line)}`, line, now: null, show: <Gone isOutside={by === 'outside'} writtenAt={its[0]?.written_at ?? 0} text={its.map(({ text }) => text).join('\n\n')} /> }
  })
}

function Gone({ isOutside, writtenAt, text }: { isOutside: boolean; writtenAt: number; text: string }): ReactNode {
  return (
    <section className="docs-left-out" aria-label="What you wrote, and was taken out">
      <p>
        {isOutside ? <>You wrote this here <Ago at={writtenAt} />. It isn’t in the file any more.</> : 'You wrote this. It isn’t on the page any more.'}
      </p>
      <Markdown text={text} />
    </section>
  )
}
