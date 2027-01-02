import { useLayoutEffect, useState, type ReactNode, type RefObject } from 'react'
import { AnyWords } from '../any-words.tsx'

/** Beside a place: a line as high as it, and its number. */
interface Beside {
  name: string
  top: number
  height: number
}

const isSame = (a: readonly Beside[], b: readonly Beside[]) =>
  a.length === b.length && a.every((one, i) => one.name === b[i]?.name && one.top === b[i].top && one.height === b[i].height)

/** Where the places stand now. Several pieces of one place are one stretch. */
function besideOf(box: HTMLElement): Beside[] {
  const { top: above } = box.getBoundingClientRect()
  const found = new Map<string, Beside>()
  for (const one of box.querySelectorAll<HTMLElement>('[data-changed]:not(.changed-passage)')) {
    const { changed: name = '' } = one.dataset
    const { top, bottom } = one.getBoundingClientRect()
    // The points under a point are places of their own.
    const under = [...one.querySelectorAll(':scope > ul, :scope > ol')].map((list) => list.getBoundingClientRect().top)
    const end = Math.min(bottom, ...under)
    const before = found.get(name)
    const from = Math.min(top - above, before?.top ?? Infinity)
    const to = Math.max(end - above, before ? before.top + before.height : -Infinity)
    found.set(name, { name, top: Math.round(from), height: Math.round(to - from) })
  }
  return [...found.values()]
}

interface BesidePlacesProps {
  /** What the places are in. It is what these are placed by, too. */
  box: RefObject<HTMLElement | null>
  /** At the right of the text: at the left the editor has the buttons of its blocks. */
  isRight?: boolean
  /** What stands beside a place, by its number: "1". */
  children: (place: string) => ReactNode
}

/** Something beside each marked place, as high as that is. */
export function BesidePlaces({ box, isRight = false, children }: BesidePlacesProps) {
  const [beside, setBeside] = useState<readonly Beside[]>([])
  useLayoutEffect(() => {
    const { current: its } = box
    if (!its) return
    const look = () => {
      const now = besideOf(its)
      setBeside((before) => (isSame(before, now) ? before : now))
    }
    // The text can also be drawn anew by itself: when it is its turn, when an issue in it gets another
    // title, or when somebody writes in it.
    const [sizes, pieces] = [new ResizeObserver(look), new MutationObserver(look)]
    sizes.observe(its)
    pieces.observe(its, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-changed', 'hidden'] })
    look()
    return () => {
      sizes.disconnect()
      pieces.disconnect()
    }
  }, [box])
  return beside.map(({ name: number, top, height }) => (
    <span key={number} className="page-beside" data-right={isRight || undefined} style={{ top, height }}>
      <AnyWords inRow>{children(number)}</AnyWords>
    </span>
  ))
}

/** A line as high as the place, with its number or whoever changed it. */
export const PlaceBar = ({ children }: { children?: ReactNode }) => <span className="page-place">{children}</span>
