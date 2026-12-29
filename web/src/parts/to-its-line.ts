import { useLayoutEffect, useRef, type RefObject } from 'react'
import { useGoesAway } from './hanging.ts'

/** For a button in a line, a row or a part of a page that can go away by itself while the line
    stays: a number that comes to nothing, a fold with nothing in it any more. The focus goes to what
    it stood in, and never to the button beside it. If the line goes too, its list sees to that.

    It gives back the `ref` for the button. */
export function useGoesToItsLine<E extends HTMLElement>(): RefObject<E | null> {
  const line = useRef<HTMLElement | null>(null)
  const button = useGoesAway<E>(() => {
    const to = line.current
    if (!to?.isConnected) return null
    // A line isn't something to press. It only has the focus until the next key.
    if (to.tabIndex < 0 && !to.hasAttribute('tabindex')) to.tabIndex = -1
    return to
  })
  useLayoutEffect(() => {
    line.current = button.current?.closest<HTMLElement>('li, tr, section') ?? null
  }, [button])
  return button
}
