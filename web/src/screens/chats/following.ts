import { useCallback, useLayoutEffect, useRef, useState } from 'react'

/** So near the end counts as there, in pixels. */
const NEAR = 32
/** So long after a wheel, a finger or a key in the list a move up is somebody's own, in ms. */
const BY_HAND = 1000

/** The piece that stands at the top of what is in sight, and how far below the edge it begins. */
interface Reads { one: Element; at: number; width: number }

function readsAt(box: HTMLElement, inside: Element): Reads {
  const { top } = box.getBoundingClientRect()
  let one = inside
  for (;;) {
    // They stand below each other, so half of them can be left out each time.
    const all = one.children
    let [from, to] = [0, all.length]
    while (from < to) {
      const middle = (from + to) >> 1
      if ((all[middle]?.getBoundingClientRect().bottom ?? 0) > top) to = middle
      else from = middle + 1
    }
    const next = all[from]
    if (!next || getComputedStyle(next).display.startsWith('inline')) return { one, at: one.getBoundingClientRect().top - top, width: box.clientWidth }
    one = next
  }
}

/** For a list of messages that grows at its end: it goes along with that as long as somebody is
    at the end, and stays where it is once they look at something further up. What comes in at
    the top moves nothing either. If it gets wider or narrower, the words break elsewhere, and the
    same ones stay in sight. WebKit mostly does that by itself. It misses it if the width changes
    twice before it has drawn anything, as when a chat begins to float on a busy Mac.

    `first` and `last`: the messages at the ends. `sent`: the newest one of the owner's. Whoever has
    just written something is at the end again. */
export function useFollowing(first: number | undefined, lastId: number | undefined, sent: number | undefined) {
  const box = useRef<HTMLDivElement>(null)
  const isAtEnd = useRef(true)
  const [away, setAway] = useState<number>()
  const was = useRef({ first, lastId })
  const follow = useCallback((yes: boolean) => {
    if (isAtEnd.current === yes) return
    isAtEnd.current = yes
    setAway(yes ? undefined : was.current.lastId)
  }, [])
  /** Where it was scrolled to last, by a hand or from here, and how high all of it was then. */
  const last = useRef({ top: 0, height: 0 })
  const reads = useRef<Reads>(null)
  const touched = useRef(-Infinity)
  const goTo = (at: HTMLElement, top: number) => {
    at.scrollTop = top
    last.current = { top: at.scrollTop, height: at.scrollHeight }
  }
  /** The word that somebody has scrolled comes a moment later than it happens, so whoever moves
      anything asks this first. */
  const look = useCallback((at: HTMLElement) => {
    const { scrollTop: top, scrollHeight: height, clientHeight } = at
    // What has just grown is below, too, and nobody went anywhere. Only whoever went up did.
    if (height - top - clientHeight <= NEAR) follow(true)
    // While an answer pours in, WebKit on Linux moves the list up a little by itself. Without a hand
    // only a jump counts, as when VoiceOver goes to another message or the scroll bar is dragged.
    else if (top < last.current.top - (performance.now() - touched.current < BY_HAND ? 0 : clientHeight / 2)) follow(false)
  }, [follow])

  useLayoutEffect(() => {
    const at = box.current
    const inside = at?.firstElementChild
    if (!at || !inside) return
    goTo(at, at.scrollHeight)
    let adjusted: number | undefined
    const onScroll = () => {
      look(at)
      // Moved, but by nobody: back to the end, also if nothing more comes.
      if (isAtEnd.current && at.scrollHeight - at.scrollTop - at.clientHeight > NEAR) goTo(at, at.scrollHeight)
      last.current = { top: at.scrollTop, height: at.scrollHeight }
      // WebKit drops the fraction of a pixel when we scroll. Measuring again after our own
      // adjustment would lose a little more each time the chat gets narrow and wide again.
      if (isAtEnd.current) reads.current = null
      else if (at.scrollTop !== adjusted) reads.current = readsAt(at, inside)
      adjusted = undefined
    }
    const grown = new ResizeObserver(() => {
      look(at)
      const was = reads.current
      if (isAtEnd.current) goTo(at, at.scrollHeight)
      else {
        if (was && was.width !== at.clientWidth && was.one.isConnected) {
          const moved = was.one.getBoundingClientRect().top - at.getBoundingClientRect().top - was.at
          if (Math.abs(moved) > 1) {
            at.scrollTop += moved
            adjusted = at.scrollTop
          }
          reads.current = { ...was, width: at.clientWidth }
        }
        // Even the same place, written anew, would stop a scroll that is still going on.
        last.current = { top: at.scrollTop, height: at.scrollHeight }
      }
    })
    grown.observe(at)
    grown.observe(inside)
    const onHand = () => { touched.current = performance.now() }
    const hands = ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const
    at.addEventListener('scroll', onScroll, { passive: true })
    for (const hand of hands) at.addEventListener(hand, onHand, { passive: true, capture: true })
    return () => {
      grown.disconnect()
      at.removeEventListener('scroll', onScroll)
      for (const hand of hands) at.removeEventListener(hand, onHand, { capture: true })
    }
  }, [look])

  useLayoutEffect(() => {
    const at = box.current
    const before = was.current
    was.current = { first, lastId }
    if (!at) return
    if (sent !== undefined && (before.lastId === undefined || sent > before.lastId)) {
      follow(true)
      goTo(at, at.scrollHeight)
    } else if (before.first !== first) {
      look(at)
      if (!isAtEnd.current) goTo(at, at.scrollTop + at.scrollHeight - last.current.height)
    }
  }, [first, lastId, sent, follow, look])
  const toEnd = () => {
    follow(true)
    if (box.current) goTo(box.current, box.current.scrollHeight)
  }
  /** Brings a message to the top, or the place in it if that would still be below the window. */
  const reveal = (message: HTMLElement, place?: DOMRect) => {
    const at = box.current
    if (!at) return
    const edge = message.getBoundingClientRect().top
    const top = edge - at.getBoundingClientRect().top + at.scrollTop - 12
    const below = place && place.bottom - edge > at.clientHeight - 60 ? place.top - edge - at.clientHeight / 3 : 0
    goTo(at, Math.max(0, top + below))
    follow(at.scrollHeight - at.scrollTop - at.clientHeight <= NEAR)
  }
  return { box, away, toEnd, reveal }
}
