import { useLayoutEffect, useRef, type RefObject } from 'react'
import { useGoesAway } from './hanging.ts'

/** What can have the focus for a moment in the place of something in it that went away. */
const PLACES = 'li, tr, [role=row], section, ol, ul, table, aside, [role=group]'

/** For a button in a line, a row or a part of a page that can go away by itself: a number that
    comes to nothing, a fold with nothing in it any more, a graph without numbers. The focus goes to
    what it stood in, and never to the button beside it. If the line goes too, the focus goes to
    the nearest place around it that is still there: its list, its table, its section. But a line with
    a `data-key` is one of a list that hands the focus on by itself, to the next line.

    It gives back the `ref` for what goes. */
export function useGoesToItsLine<E extends HTMLElement>(): RefObject<E | null> {
  const around = useRef<HTMLElement[]>([])
  const it = useGoesAway<E>(() => {
    const [nearest] = around.current
    if (nearest?.hasAttribute('data-key') && !nearest.isConnected) return null
    const to = around.current.find((one) => one.isConnected)
    // A line isn't something to press. It only has the focus until the next key.
    if (to && to.tabIndex < 0 && !to.hasAttribute('tabindex')) to.tabIndex = -1
    return to
  })
  useLayoutEffect(() => {
    // Now, because afterwards nothing says any more where it stood.
    const found: HTMLElement[] = []
    for (let one = it.current?.parentElement?.closest<HTMLElement>(PLACES); one; one = one.parentElement?.closest<HTMLElement>(PLACES)) found.push(one)
    around.current = found
  }, [it])
  return it
}
