import { useEffect, useEffectEvent, type RefObject } from 'react'

/** So long something has to stand in the window before it counts as read, in milliseconds. */
const LOOKED = 1000
/** So much of it has to be in sight, or so much of the window full of it. */
const ENOUGH = 0.6

/** Nobody sees a page behind another window, or below a question or the search. */
const isAt = () => document.visibilityState === 'visible' && document.hasFocus() && !document.querySelector('.veil:not([data-exiting])')

/** The text of a page, as it can be written, read or seen as text. Nothing that stands around it. */
const TEXT = ':scope > .page-text .page-write, :scope > .page-text .markdown, .page-plain textarea'

/** Says which of the marked places (`data-changed`) somebody had in front of them: in sight for a
    moment, in a window that they were at. With `marks` off it says so once of the text itself, with no
    place: what stands around that, such as the line about suggestions, is no text. A page that was only opened is never said. `of`: another one begins anew. */
export function useInFront(root: RefObject<HTMLElement | null>, { isOn, marks, of, onSeen }: { isOn: boolean; marks: boolean; of: string; onSeen: (places: readonly number[]) => void }) {
  const seen = useEffectEvent(onSeen)
  useEffect(() => {
    const box = root.current
    if (!isOn || !box) return
    const inSight = new Set<Element>()
    const since = new Map<Element, ReturnType<typeof setTimeout>>()
    const done = new Set<string>()
    const nameOf = (one: Element) => (marks ? (one as HTMLElement).dataset['changed'] ?? '' : 'page')
    const stop = (one: Element) => {
      clearTimeout(since.get(one))
      since.delete(one)
    }
    const start = (one: Element) => {
      if (since.has(one) || done.has(nameOf(one)) || !isAt()) return
      since.set(one, setTimeout(() => {
        since.delete(one)
        if (!inSight.has(one) || done.has(nameOf(one))) return
        // A question came up meanwhile. It begins anew once that has gone.
        if (!isAt()) return
        done.add(nameOf(one))
        seen(marks ? [Number(nameOf(one))] : [])
      }, LOOKED))
    }
    const look = new IntersectionObserver((all) => {
      for (const { target, isIntersecting, intersectionRatio, intersectionRect, rootBounds } of all) {
        const isFull = intersectionRect.height >= ENOUGH * (rootBounds?.height ?? window.innerHeight)
        if (isIntersecting && (!marks || intersectionRatio >= ENOUGH || isFull)) {
          inSight.add(target)
          start(target)
        } else {
          inSight.delete(target)
          stop(target)
        }
      }
    }, { threshold: [0, 0.1, 0.2, 0.3, 0.4, 0.5, ENOUGH, 0.8, 1] })
    const watched = new Set<Element>()
    const watch = () => {
      const now = new Set<Element>(box.querySelectorAll(marks ? '[data-changed]' : TEXT))
      for (const one of watched) {
        if (now.has(one)) continue
        look.unobserve(one)
        watched.delete(one)
        inSight.delete(one)
        stop(one)
      }
      for (const one of now) {
        if (watched.has(one)) continue
        watched.add(one)
        look.observe(one)
      }
    }
    // A long text is drawn piece by piece, and the editor comes a moment after the page.
    const drawn = new MutationObserver(watch)
    drawn.observe(box, { childList: true, subtree: true, ...(marks && { attributes: true, attributeFilter: ['data-changed'] }) })
    watch()
    const turn = () => {
      for (const one of inSight) {
        if (isAt()) start(one)
        else stop(one)
      }
    }
    const ends = new AbortController()
    for (const event of ['focus', 'blur'] as const) window.addEventListener(event, turn, ends)
    for (const event of ['visibilitychange', 'pointermove', 'keyup', 'scroll'] as const) document.addEventListener(event, turn, { signal: ends.signal, capture: true, passive: true })
    return () => {
      ends.abort()
      look.disconnect()
      drawn.disconnect()
      for (const one of since.keys()) clearTimeout(since.get(one))
    }
  }, [root, isOn, marks, of])
}
