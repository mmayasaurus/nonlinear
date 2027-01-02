import { activeMain } from './panes/active.ts'
import { useEffect, useEffectEvent, useRef, type RefObject } from 'react'
import type { ReturnTo } from './hanging.ts'

/** Whether it is drawn at all. What isn't can't have the focus. */
export const isShown = (one: Element) => one.getClientRects().length > 0

/** The same place, if it is connected and drawn. Else it counts as gone. */
export const ifShown = (one: HTMLElement | null | undefined) => (one && one.isConnected && isShown(one) ? one : null)

/** For a box that hides some of its parts when it gets narrower or wider. If the focus was on one
    of those, nothing would have it. It goes where `returnTo` says then, or else to the page.
    Whoever sits here changed the size by hand and isn't in the middle of a word, so the keys
    don't rest.

    It gives back the `ref` for the box. */
export function useStaysShown<E extends HTMLElement>(returnTo?: ReturnTo): RefObject<E | null> {
  const box = useRef<E>(null)
  const where = useEffectEvent(() => returnTo?.())
  useEffect(() => {
    const { current: around } = box
    if (!around) return
    let had: Element | null = null
    const come = ({ target }: FocusEvent) => {
      had = target instanceof Element ? target : null
    }
    const leave = ({ target }: FocusEvent) => {
      // What is hidden loses the focus too, and is still what somebody was at. Any other was left.
      // While the window has no focus, the page still knows what had it.
      queueMicrotask(() => {
        if (had === target && had !== null && isShown(had) && had !== document.activeElement) had = null
      })
    }
    const sizes = new ResizeObserver(() => {
      if (!had || isShown(had)) return
      const isHidden = had.isConnected
      had = null
      // What was taken away wasn't hidden by the new size, and whoever took it away saw to the focus.
      if (!isHidden) return
      const has = document.activeElement
      if (!has || has === document.body || !isShown(has)) (ifShown(where()) ?? activeMain())?.focus()
    })
    sizes.observe(around)
    around.addEventListener('focusin', come)
    around.addEventListener('focusout', leave)
    return () => {
      sizes.disconnect()
      around.removeEventListener('focusin', come)
      around.removeEventListener('focusout', leave)
    }
  }, [])
  return box
}
