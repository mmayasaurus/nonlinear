import { useEffect, useEffectEvent, type RefObject } from 'react'

/** So long something has to stand in the window before it counts as read, in milliseconds. */
const LOOKED = 1000
/** So much of it has to be in sight at once. */
const ENOUGH = 0.6

/** Nobody sees a page behind another window, or below a question or the search. */
const isAt = () => document.visibilityState === 'visible' && document.hasFocus() && !document.querySelector('.veil:not([data-exiting])')

/** The text of a page, as it can be written, read or seen as text. Nothing that stands around it. */
const TEXT = ':scope > .page-text .page-write, :scope > .page-text .markdown, .page-plain textarea'

/** What is new and what is gone in a marked place. The words around it can be in sight without it. */
const CHANGED = '[data-changed] :is(.changed-new, .changed-gone), [data-changed]:is(.changed-new, .changed-gone)'
/** So much of something that is higher than the window has to have been in sight, a part at a time. */
const MOST = 0.9

/** What of it is in sight, in pixels from its own top. */
function partOf(one: Element): { part: [number, number]; height: number; isHigher: boolean } {
  const { top: at, bottom: end, height } = one.getBoundingClientRect()
  let [top, bottom] = [0, window.innerHeight]
  for (let box = one.parentElement; box; box = box.parentElement) {
    if (getComputedStyle(box).overflowY === 'visible') continue
    const { top: from, bottom: to } = box.getBoundingClientRect()
    ;[top, bottom] = [Math.max(top, from), Math.min(bottom, to)]
  }
  return { part: [Math.max(at, top) - at, Math.min(end, bottom) - at], height, isHigher: height > bottom - top }
}

/** How much of it these cover together. */
function covered(parts: readonly (readonly [number, number])[]): number {
  let [all, last] = [0, 0]
  for (const [from, to] of parts.toSorted((a, b) => a[0] - b[0])) {
    all += Math.max(0, to - Math.max(from, last))
    last = Math.max(last, to)
  }
  return all
}

/** Says which of the marked places (`data-changed`) somebody had in front of them: in sight for a
    moment, in a window that they were at. Of each place that is all that changed in it, and never what is
    only shown cut short (`data-cut`). With `marks` off it says so once of the text itself, with no
    place: what stands around that, such as the line about suggestions, is no text. A page that was only opened is never said. `of`: another one begins anew. */
export function useInFront(root: RefObject<HTMLElement | null>, { isOn, marks, of, onSeen }: { isOn: boolean; marks: boolean; of: string; onSeen: (places: readonly number[]) => void }) {
  const seen = useEffectEvent(onSeen)
  useEffect(() => {
    const box = root.current
    if (!isOn || !box) return
    const inSight = new Set<Element>()
    const since = new Map<Element, ReturnType<typeof setTimeout>>()
    const done = new Set<string>()
    /** What belongs to each place, and what of that was in sight. */
    let groups = new Map<string, Element[]>()
    const looked = new Set<Element>()
    const parts = new Map<Element, [number, number][]>()
    const nameOf = (one: Element) => (marks ? one.closest<HTMLElement>('[data-changed]')?.dataset['changed'] ?? '' : 'page')
    const isCut = (one: Element) => one.closest('[data-cut]') !== null
    const stop = (one: Element) => {
      clearTimeout(since.get(one))
      since.delete(one)
    }
    const start = (one: Element) => {
      if (since.has(one) || looked.has(one) || done.has(nameOf(one)) || !isAt()) return
      const { part: [from, to] } = marks ? partOf(one) : { part: [0, 0] }
      since.set(one, setTimeout(() => {
        since.delete(one)
        if (!inSight.has(one) || done.has(nameOf(one))) return
        // A question came up meanwhile. It begins anew once that has gone.
        if (!isAt()) return
        if (marks) {
          // The same words go on once it is shown whole, so its beginning counts only then, too.
          if (isCut(one)) return
          // What was there all that time. Something can also scroll in a box much lower than the window.
          const now = partOf(one)
          const part: [number, number] = [Math.max(from, now.part[0]), Math.min(to, now.part[1])]
          const before = parts.get(one) ?? []
          if (now.isHigher && covered([...before, part]) > covered(before)) parts.set(one, [...before, part])
          const isEnough = now.isHigher ? covered(parts.get(one) ?? []) >= MOST * now.height : part[1] - part[0] >= ENOUGH * now.height
          if (!isEnough) {
            // Whoever reads on sees the rest of it later.
            start(one)
            return
          }
          looked.add(one)
          if (!groups.get(nameOf(one))?.every((other) => looked.has(other))) return
        }
        done.add(nameOf(one))
        seen(marks ? [Number(nameOf(one))] : [])
      }, LOOKED))
    }
    const look = new IntersectionObserver((all) => {
      for (const { target, isIntersecting } of all) {
        if (isIntersecting) {
          inSight.add(target)
          start(target)
        } else {
          inSight.delete(target)
          stop(target)
        }
      }
    })
    const watched = new Set<Element>()
    const watch = () => {
      const now = new Set<Element>(box.querySelectorAll(marks ? CHANGED : TEXT))
      if (marks) {
        groups = new Map()
        for (const one of now) groups.set(nameOf(one), [...groups.get(nameOf(one)) ?? [], one])
        // One that shows no words of its own, such as a line that is only a picture.
        for (const one of box.querySelectorAll('[data-changed]')) {
          if (!groups.has(nameOf(one))) groups.set(nameOf(one), [one])
          else if (!groups.get(nameOf(one))?.includes(one)) continue
          now.add(one)
        }
      }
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
      // What was cut can be whole now.
      for (const one of inSight) start(one)
    }
    // A long text is drawn piece by piece, and the editor comes a moment after the page.
    const drawn = new MutationObserver(watch)
    drawn.observe(box, { childList: true, subtree: true, ...(marks && { attributes: true, attributeFilter: ['data-changed', 'data-cut'] }) })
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
