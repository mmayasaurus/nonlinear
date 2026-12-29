import { useRef } from 'react'
import { toast } from '../../parts/toast.tsx'
import type { WholeLook } from '../yours/made-of.ts'

interface Now {
  look: WholeLook
  on: number | null
}
/** Brings back what was taken away, and leaves alone what somebody chose since. */
type Back = (now: Now) => Now

/** For what throws away colors or fonts that nobody saved: a message with "Undo", the only way back.
    There is never more than one. If something else is thrown away while it shows, one new message
    brings back all of it, the last first. */
export function useWayBack(onBack: (change: Back) => void) {
  const open = useRef<{ close: () => void; backs: readonly Back[] } | null>(null)
  return (text: string, note: string, back: Back) => {
    const before = open.current
    const mine: { close: () => void; backs: readonly Back[] } = { close: () => undefined, backs: [...(before?.backs ?? []), back] }
    open.current = mine
    before?.close()
    mine.close = toast({
      text,
      note: before ? `${note} Undo brings back what was before that, too.` : note,
      action: {
        name: 'Undo',
        icon: 'undo',
        onPress: () => {
          onBack((now) => mine.backs.reduceRight((so, one) => one(so), now))
        },
      },
      onlyWayBack: true,
      onGone: () => {
        if (open.current === mine) open.current = null
      },
    })
  }
}
