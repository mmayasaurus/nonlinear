import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { AnyWords } from '../any-words.tsx'
import type { ChangedPlace } from '../changed.ts'
import { Markdown, PageLevels, type PageHref, type Slot } from '../markdown.tsx'
import './page.css'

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
  for (const one of box.querySelectorAll<HTMLElement>('[data-changed]')) {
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

interface MarkedTextProps {
  text: string
  places: readonly ChangedPlace[]
  slots?: readonly Slot[]
  pages?: PageHref | undefined
  /** What stands beside a place, by its number: "1". */
  children: (place: string) => ReactNode
}

/** A text with marks in it, and with something beside each place that has them. */
export function MarkedText({ text, places, slots, pages, children }: MarkedTextProps) {
  const box = useRef<HTMLDivElement>(null)
  const [beside, setBeside] = useState<readonly Beside[]>([])
  useLayoutEffect(() => {
    const { current: its } = box
    if (!its) return
    const look = () => {
      const now = besideOf(its)
      setBeside((before) => (isSame(before, now) ? before : now))
    }
    // The text can also be drawn anew by itself: when it is its turn, or when an issue in it
    // gets another title.
    const [sizes, pieces] = [new ResizeObserver(look), new MutationObserver(look)]
    sizes.observe(its)
    pieces.observe(its, { childList: true, subtree: true })
    look()
    return () => {
      sizes.disconnect()
      pieces.disconnect()
    }
  }, [text, places])
  return (
    <div className="page-changed">
      <div ref={box}>
        <PageLevels value>
          <Markdown text={text} places={places} pages={pages} {...(slots && { slots })} />
        </PageLevels>
      </div>
      {beside.map(({ name: number, top, height }) => (
        <span key={number} className="page-beside" style={{ top, height }}>
          <AnyWords inRow>{children(number)}</AnyWords>
        </span>
      ))}
    </div>
  )
}

interface ChangedTextProps extends Omit<MarkedTextProps, 'children'> {
  /** What it is the text of, for VoiceOver. */
  name: string
  /** Who changed a place, by its number from 1, in the place of that number. */
  who?: ((place: number) => ReactNode) | undefined
}

/** The text of a page with what somebody has just changed in it. It can only be read: the old
    words are in it too. */
export function ChangedText({ name, who, ...rest }: ChangedTextProps) {
  return (
    <div className="page-text" role="group" aria-label={`${name}, marked changes`}>
      <MarkedText {...rest}>
        {/* VoiceOver hears the number where the words are: "Place 1. New: …" */}
        {(number) => <span className="page-place" aria-hidden={who ? undefined : true} data-who={who && ''}>{who ? who(Number(number)) : <span>{number}</span>}</span>}
      </MarkedText>
    </div>
  )
}
