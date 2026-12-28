import { useLayoutEffect, useRef } from 'react'

/** So near the end counts as there, in pixels. */
const NEAR = 32

/** For a list of messages that grows at its end: it goes along with that as long as somebody is
    at the end, and stays where it is once they look at something further up. What comes in at
    the top moves nothing either.

    `first`: the oldest message that is there. `sent`: the newest one of the owner's. Whoever has
    just written something is at the end again. */
export function useFollowing(first: number | undefined, sent: number | undefined) {
  const box = useRef<HTMLDivElement>(null)
  const isAtEnd = useRef(true)
  /** Where it was scrolled to last, by a hand or from here, and how far that is from the end. */
  const last = useRef({ top: 0, toEnd: 0 })
  const goTo = (at: HTMLElement, top: number) => {
    at.scrollTop = top
    last.current = { top: at.scrollTop, toEnd: at.scrollHeight - at.scrollTop }
  }

  useLayoutEffect(() => {
    const at = box.current
    const inside = at?.firstElementChild
    if (!at || !inside) return
    const look = () => {
      const { scrollTop: top, scrollHeight, clientHeight } = at
      // What has just grown is below, too, and nobody went anywhere. Only whoever went up did.
      if (scrollHeight - top - clientHeight <= NEAR) isAtEnd.current = true
      else if (top < last.current.top) isAtEnd.current = false
      last.current = { top, toEnd: scrollHeight - top }
    }
    const grown = new ResizeObserver(() => {
      goTo(at, isAtEnd.current ? at.scrollHeight : at.scrollTop)
    })
    grown.observe(at)
    grown.observe(inside)
    at.addEventListener('scroll', look, { passive: true })
    return () => {
      grown.disconnect()
      at.removeEventListener('scroll', look)
    }
  }, [])

  const was = useRef({ first, sent })
  useLayoutEffect(() => {
    const at = box.current
    const before = was.current
    was.current = { first, sent }
    if (!at) return
    if (before.sent !== sent) {
      isAtEnd.current = true
      goTo(at, at.scrollHeight)
    } else if (before.first !== first && !isAtEnd.current) goTo(at, at.scrollHeight - last.current.toEnd)
  }, [first, sent])
  return box
}
