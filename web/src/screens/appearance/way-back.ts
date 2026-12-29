import { useEffect, useLayoutEffect, useRef } from 'react'
import { toast } from '../../parts/toast.tsx'
import type { WholeLook } from '../yours/made-of.ts'

interface Now {
  look: WholeLook
  on: number | null
}
/** Brings back what was taken away, and leaves alone what somebody chose since. */
type Back = (now: Now) => Now
interface Message {
  text: string
  note: string
  /** What all of it brings back, the oldest first. */
  backs: readonly Back[]
}

/** For what throws away colors or fonts that nobody saved: a message with "Undo", the only way back.
    There is never more than one. If something else is thrown away while it shows, one new message
    brings back all of it, the last first. `off`: the server is away. Then "Undo" says so, and stays
    for later. */
export function useWayBack(onBack: (change: Back) => void, off: string | undefined) {
  const open = useRef<{ close: () => void; backs: readonly Back[] } | null>(null)
  const now = useRef({ onBack, off })
  useLayoutEffect(() => {
    now.current = { onBack, off }
  })
  // The Undo goes with the page, as that of `useThrowAway` does. From somewhere else nobody can see
  // what it would write over: the look as this page saw it last may be old by then.
  useEffect(() => {
    const last = open
    return () => {
      last.current?.close()
    }
  }, [])
  const say = (message: Message, why?: string) => {
    const { text, note, backs } = message
    const mine: { close: () => void; backs: readonly Back[] } = { close: () => undefined, backs }
    open.current = mine
    mine.close = toast({
      text,
      note: why === undefined ? note : `${note} ${why}.`,
      action: {
        name: 'Undo',
        icon: 'undo',
        onPress: () => {
          if (now.current.off !== undefined) say(message, now.current.off)
          else now.current.onBack((so) => backs.reduceRight((all, one) => one(all), so))
        },
      },
      onlyWayBack: true,
      onGone: () => {
        if (open.current === mine) open.current = null
      },
    })
  }
  return (text: string, note: string, back: Back) => {
    const before = open.current
    // Before the old message goes, which would begin anew otherwise.
    open.current = null
    before?.close()
    say({ text, note: before ? `${note} Undo brings back what was before that, too.` : note, backs: [...(before?.backs ?? []), back] })
  }
}
