import { useEffect, useLayoutEffect, useRef } from 'react'
import { toast } from '../../parts/toast.tsx'
import type { WholeLook } from '../yours/made-of.ts'
import { sameAs, takeBack, type On, type Step } from './wear.ts'

interface Message {
  text: string
  note: string
  /** What all of it brings back, the oldest first. */
  steps: readonly Step[]
}

/** For what throws away colors or fonts that nobody saved: a message with "Undo", the only way back.
    There is never more than one. If something else is thrown away while it shows, one new message
    brings back all of it, the last first. What somebody chose since stays: `takeBack` sees to that. `off`: the server is away. Then "Undo" says so, and stays
    for later. `look` and `on`: how it is. If all of it is back already, with ⌘Z or because the server
    said no, the message goes. */
export function useWayBack(onBack: (change: (now: On) => On) => void, off: string | undefined, look: WholeLook, on: number | null) {
  const open = useRef<{ close: () => void; steps: readonly Step[] } | null>(null)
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
  useEffect(() => {
    const before = open.current?.steps[0]?.before
    if (before?.on === on && before.look.mode === look.mode && sameAs(before.look) === sameAs(look)) open.current?.close()
  }, [look, on])
  const say = (message: Message, why?: string) => {
    const { text, note, steps } = message
    const mine: { close: () => void; steps: readonly Step[] } = { close: () => undefined, steps }
    open.current = mine
    mine.close = toast({
      text,
      note: why === undefined ? note : `${note} ${why}.`,
      action: {
        name: 'Undo',
        icon: 'undo',
        onPress: () => {
          if (now.current.off !== undefined) say(message, now.current.off)
          else now.current.onBack((so) => steps.reduceRight(takeBack, so))
        },
      },
      onlyWayBack: true,
      onGone: () => {
        if (open.current === mine) open.current = null
      },
    })
  }
  return (text: string, note: string, step: Step) => {
    const before = open.current
    // Before the old message goes, which would begin anew otherwise.
    open.current = null
    before?.close()
    say({ text, note: before ? `${note} Undo brings back what was before that, too.` : note, steps: [...(before?.steps ?? []), step] })
  }
}
