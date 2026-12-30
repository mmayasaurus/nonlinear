import { useCallback, useRef, useState } from 'react'

// A board can have a column for each issue that has others below it: hundreds of them. Each list
// of cards costs time, also an empty one, so only the columns near what is in sight have theirs.
// The others have their head, and room for as many cards as they have.

/** With so many columns all of them have their cards. */
const FEW = 12
/** About as high as a card, with the gap below it. */
const CARD = 127

/** What must not go while it is far away: what has the focus, and what is being dragged. */
const isHeld = (column: Element) => column.matches(':focus-within') || column.querySelector('[data-dragging], [data-carried]') !== null

export interface Near {
  isNear: (id: string) => boolean
  /** For the element of each column. */
  watch: (column: HTMLElement | null) => (() => void) | undefined
  /** How far each column was scrolled, by its ID. It is kept while it is far away. */
  scrolled: Map<string, number>
}

/** `ids`: the columns, in their order. What they stand in scrolls to the side. */
export function useNear(ids: readonly string[]): Near {
  const isMany = ids.length > FEW
  const [near, setNear] = useState<ReadonlySet<string> | null>(null)
  const [scrolled] = useState(() => new Map<string, number>())
  const inSight = useRef(new Set<Element>())
  const watching = useRef<IntersectionObserver>(null)
  const watch = useCallback((column: HTMLElement | null) => {
    if (!column) return undefined
    watching.current ??= new IntersectionObserver(
      (changed) => {
        const now = inSight.current
        for (const { target, isIntersecting } of changed) {
          if (isIntersecting) now.add(target)
          else if (!isHeld(target)) now.delete(target)
        }
        // One that was held is far away since, and nothing tells of that a second time.
        const all = [...now].filter((one) => one.isConnected)
        setNear(new Set(all.map((one) => (one as HTMLElement).dataset['column'] ?? '')))
      },
      // As much again on either side, so that whoever scrolls or goes on with the keys finds cards.
      // Without its root the margin would do nothing, and the columns are there before the board has
      // its ref.
      { root: column.parentElement, rootMargin: '0px 100%' },
    )
    const its = watching.current
    its.observe(column)
    return () => {
      its.unobserve(column)
      inSight.current.delete(column)
    }
  }, [])
  return { isNear: (id) => !isMany || (near?.has(id) ?? ids.indexOf(id) < FEW), watch, scrolled }
}

/** The room of a column whose cards aren't drawn, in pixels. */
export const roomOf = (count: number) => count * CARD
