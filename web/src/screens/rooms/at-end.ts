import { Component, useEffect, useEffectEvent, useLayoutEffect, useRef, type RefObject } from 'react'

/** So near the end counts as there, in pixels. */
const NEAR = 32

interface AtEnd {
  /** What is drawn goes up to the newest message. */
  hasNewest: boolean
  /** The newest line. */
  last: string | undefined
  /** How often the owner has written something: they are at the end again then. */
  wrote: number
  /** The end is on the screen. */
  onEnd: () => void
  /** Somebody came to the end, or left it. */
  onMoved: (isAtEnd: boolean) => void
}

/** For the messages of a room: it goes along with what comes in at the end as long as somebody is
    at the end, and stays where it is once they have scrolled up. `KeepsPlace` belongs to it. */
export function useAtEnd({ hasNewest, last, wrote, onEnd, onMoved }: AtEnd) {
  const box = useRef<HTMLDivElement>(null)
  const isAtEnd = useRef(true)
  /** How high everything was, and how much of it showed, when somebody last looked. */
  const size = useRef('')
  /** How far down it was then. */
  const top = useRef(0)
  const nearEnd = (at: HTMLElement) => hasNewest && at.scrollHeight - at.scrollTop - at.clientHeight <= NEAR
  const isNear = useEffectEvent(nearEnd)
  const seen = useEffectEvent(() => {
    // In a place that isn't drawn everything is 0 pixels high, and nobody sees it.
    if (isAtEnd.current && hasNewest && document.visibilityState === 'visible' && (box.current?.clientHeight ?? 0) > 0) onEnd()
  })
  const goes = (now: boolean) => {
    if (isAtEnd.current === now) return
    isAtEnd.current = now
    onMoved(now)
  }
  const be = useEffectEvent(goes)
  /** Whoever scrolls up leaves the end, also if the browser hasn't said so yet. What grows never
      leads up, and what shrinks leads to the end. */
  const lookUp = useEffectEvent((at: HTMLElement) => {
    if (at.scrollTop < top.current && !nearEnd(at)) goes(false)
  })

  useLayoutEffect(() => {
    const at = box.current
    const inside = at?.firstElementChild
    if (!at || !inside) return
    const onScroll = () => {
      if (isNear(at)) {
        be(true)
        seen()
        // If something has just grown, the end is further down and nobody went anywhere: `grown` goes
        // along with it.
      } else if (sizeOf(at) === size.current) be(false)
      else lookUp(at)
      top.current = at.scrollTop
    }
    const grown = new ResizeObserver(() => {
      if (sizeOf(at) === size.current) return
      lookUp(at)
      if (isAtEnd.current) at.scrollTop = at.scrollHeight
      size.current = sizeOf(at)
      top.current = at.scrollTop
      seen()
    })
    grown.observe(at)
    grown.observe(inside)
    at.addEventListener('scroll', onScroll, { passive: true })
    document.addEventListener('visibilitychange', seen)
    return () => {
      grown.disconnect()
      at.removeEventListener('scroll', onScroll)
      document.removeEventListener('visibilitychange', seen)
    }
  }, [])

  const had = useRef(wrote)
  useLayoutEffect(() => {
    const at = box.current
    if (!at) return
    lookUp(at)
    if (wrote !== had.current) be(true)
    had.current = wrote
    if (isAtEnd.current) at.scrollTop = at.scrollHeight
    size.current = sizeOf(at)
    top.current = at.scrollTop
  }, [wrote, last])

  useEffect(() => {
    if (last !== undefined) seen()
  }, [last])
  return {
    box,
    isAtEnd,
    /** To call when something has just opened or closed by a press: what was pressed stays where it
        is, also if somebody was at the end. */
    toggled: () => {
      const at = box.current
      if (!at) return
      goes(nearEnd(at))
      size.current = sizeOf(at)
      top.current = at.scrollTop
    },
  }
}

const sizeOf = (at: HTMLElement) => `${String(at.scrollHeight)} ${String(at.clientHeight)}`

interface KeepsPlaceProps {
  box: RefObject<HTMLElement | null>
  /** Whoever is at the end goes along, and nothing is kept. */
  isAtEnd: RefObject<boolean>
  /** What is drawn. Something can only move when this is another one. */
  of: unknown
}

/** The lines that begin on the screen, from the top on, or else the one that goes over all of it. */
function placesIn(box: HTMLElement): Map<string, number> {
  const { top, bottom } = box.getBoundingClientRect()
  const places = new Map<string, number>()
  let above: [string, number] | undefined
  for (const line of box.querySelectorAll<HTMLElement>('[data-key]')) {
    const { top: at } = line.getBoundingClientRect()
    const key = line.dataset['key'] ?? ''
    if (at < top) above = [key, at]
    else if (at < bottom) places.set(key, at)
  }
  if (above) places.set(...above)
  return places
}

/** What somebody reads stays where it is, whatever comes or goes above it. WebKit does that by
    itself, but not at the very top, and an older one not at all. So this looks where a line stood
    before, and moves everything by as much as is missing.

    A class, because only one hears of a change right before it is drawn: React has no hook for
    that. See https://react.dev/reference/react/Component#getsnapshotbeforeupdate */
export class KeepsPlace extends Component<KeepsPlaceProps> {
  override shouldComponentUpdate(next: KeepsPlaceProps) {
    return next.of !== this.props.of
  }

  override getSnapshotBeforeUpdate(): Map<string, number> | null {
    const { box, isAtEnd } = this.props
    return box.current && !isAtEnd.current ? placesIn(box.current) : null
  }

  override componentDidUpdate(_props: KeepsPlaceProps, _state: unknown, places: Map<string, number> | null) {
    const at = this.props.box.current
    if (!at || !places) return
    const now = new Map([...at.querySelectorAll<HTMLElement>('[data-key]')].map((line) => [line.dataset['key'] ?? '', line]))
    for (const [key, before] of places) {
      const line = now.get(key)
      if (!line) continue
      at.scrollTop += line.getBoundingClientRect().top - before
      return
    }
  }

  override render() {
    return null
  }
}
