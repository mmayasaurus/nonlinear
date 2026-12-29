import { useLayoutEffect, useRef } from 'react'

/** So near the end counts as there, in pixels. */
const NEAR = 32

/** For a list of messages that grows at its end: it goes along with that as long as somebody is
    at the end, and stays where it is once they look at something further up. What comes in at
    the top moves nothing either.

    `first` and `last`: the messages at the ends. `sent`: the newest one of the owner's. Whoever has
    just written something is at the end again. */
export function useFollowing(first: number | undefined, lastId: number | undefined, sent: number | undefined) {
  const box = useRef<HTMLDivElement>(null)
  const isAtEnd = useRef(true)
  /** Where it was scrolled to last, by a hand or from here, and how high all of it was then. */
  const last = useRef({ top: 0, height: 0 })
  const goTo = (at: HTMLElement, top: number) => {
    at.scrollTop = top
    last.current = { top: at.scrollTop, height: at.scrollHeight }
  }
  /** The word that somebody has scrolled comes a moment later than it happens, so whoever moves
      anything asks this first. */
  const look = (at: HTMLElement) => {
    const { scrollTop: top, scrollHeight: height, clientHeight } = at
    // What has just grown is below, too, and nobody went anywhere. Only whoever went up did.
    if (height - top - clientHeight <= NEAR) isAtEnd.current = true
    else if (top < last.current.top) isAtEnd.current = false
  }

  useLayoutEffect(() => {
    const at = box.current
    const inside = at?.firstElementChild
    if (!at || !inside) return
    goTo(at, at.scrollHeight)
    const onScroll = () => {
      look(at)
      last.current = { top: at.scrollTop, height: at.scrollHeight }
    }
    const grown = new ResizeObserver(() => {
      look(at)
      if (isAtEnd.current) goTo(at, at.scrollHeight)
      // Even the same place, written anew, would stop a scroll that is still going on.
      else last.current = { top: at.scrollTop, height: at.scrollHeight }
    })
    grown.observe(at)
    grown.observe(inside)
    at.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      grown.disconnect()
      at.removeEventListener('scroll', onScroll)
    }
  }, [])

  const was = useRef({ first, lastId })
  useLayoutEffect(() => {
    const at = box.current
    const before = was.current
    was.current = { first, lastId }
    if (!at) return
    if (sent !== undefined && (before.lastId === undefined || sent > before.lastId)) {
      isAtEnd.current = true
      goTo(at, at.scrollHeight)
    } else if (before.first !== first) {
      look(at)
      if (!isAtEnd.current) goTo(at, at.scrollTop + at.scrollHeight - last.current.height)
    }
  }, [first, lastId, sent])
  return box
}
