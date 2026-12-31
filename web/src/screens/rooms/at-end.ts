import { Component, useEffect, useEffectEvent, useLayoutEffect, useRef, type RefObject } from 'react'

/** So near the end counts as there, in pixels. */
const NEAR = 32

interface AtEnd {
  /** What is drawn goes up to the newest message. */
  hasNewest: boolean
  /** The newest line. */
  last: string | undefined
  /** Changes whenever what is rendered changes, such as showing settled talks again. */
  watch?: unknown
  /** How often the owner has written something: they are at the end again then. */
  wrote: number
  /** Checks what is actually displayed in `box` and reports what was seen. */
  onVisible: (box: HTMLElement) => void
  /** Somebody came to the end, or left it. */
  onMoved: (isAtEnd: boolean) => void
}

/** For the messages of a room: it goes along with what comes in at the end as long as somebody is
    at the end, and stays where it is once they have scrolled up. `KeepsPlace` belongs to it. */
export function useAtEnd({ hasNewest, last, watch, wrote, onVisible, onMoved }: AtEnd) {
  const box = useRef<HTMLDivElement>(null)
  const isAtEnd = useRef(true)
  /** How high everything was, and how much of it showed, when somebody last looked. */
  const size = useRef('')
  const nearEnd = (at: HTMLElement) => hasNewest && at.scrollHeight - at.scrollTop - at.clientHeight <= NEAR
  const isNear = useEffectEvent(nearEnd)
  const checkSeen = () => {
    const at = box.current
    // In a place that isn't drawn everything is 0 pixels high, and nobody sees it.
    if (document.visibilityState === 'visible' && at && at.clientHeight > 0) onVisible(at)
  }
  const seen = useEffectEvent(checkSeen)
  const goes = (now: boolean) => {
    if (isAtEnd.current === now) return
    isAtEnd.current = now
    onMoved(now)
  }
  const be = useEffectEvent(goes)
  /** Whoever scrolls up leaves the end. If the size is another one, something has just grown, and
      nobody went anywhere: `grown` goes along with it. */
  const lookUp = () => {
    const at = box.current
    if (at && sizeOf(at) === size.current && !nearEnd(at)) goes(false)
  }
  const hasGoneUp = useEffectEvent(lookUp)

  useLayoutEffect(() => {
    const at = box.current
    const inside = at?.firstElementChild
    if (!at || !inside) return
    const onScroll = () => {
      if (isNear(at)) be(true)
      else hasGoneUp()
      seen()
    }
    const grown = new ResizeObserver(() => {
      if (sizeOf(at) === size.current) return
      if (isAtEnd.current) at.scrollTop = at.scrollHeight
      size.current = sizeOf(at)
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
    if (wrote !== had.current) be(true)
    had.current = wrote
    if (isAtEnd.current) at.scrollTop = at.scrollHeight
    size.current = sizeOf(at)
  }, [wrote, last])

  useEffect(() => {
    if (last !== undefined) seen()
  }, [last, hasNewest, watch])
  return {
    box,
    isAtEnd,
    /** To call right before what is drawn changes: the browser says a moment later that somebody
        scrolled, and that would be too late. */
    lookUp,
    /** To call when somebody asks for what is further up: they stay with what they see now, and what
        comes at the end doesn't take them along. */
    leave: () => { goes(false) },
    /** To call right after what is drawn has changed. Whoever asked for older ones in a short room is
        at the end all the time, and nothing scrolls there that would say so. */
    lookDown: () => {
      if (box.current && nearEnd(box.current)) goes(true)
    },
    /** To call when something has just opened or closed by a press: what was pressed stays where it
        is, also if somebody was at the end. */
    toggled: () => {
      const at = box.current
      if (!at) return
      goes(nearEnd(at))
      size.current = sizeOf(at)
      checkSeen()
    },
  }
}

const sizeOf = (at: HTMLElement) => `${String(at.scrollHeight)} ${String(at.clientHeight)}`

interface KeepsPlaceProps {
  box: RefObject<HTMLElement | null>
  /** Whoever is at the end goes along, and nothing is kept. */
  isAtEnd: RefObject<boolean>
  /** Looks whether they still are, right before a change. */
  lookUp: () => void
  /** Looks whether they are again, right after it. */
  lookDown: () => void
  /** What is drawn. Something can only move when this is another one. */
  of: unknown
}

// A reply can become the first message on the page. Its label and the unread line
// can come and go above it, so keep the message itself in place.
function lineTop(line: HTMLElement) {
  return (line.querySelector('[data-message]') ?? line).getBoundingClientRect().top
}

/** The lines that begin on the screen, from the top on, or else the one that goes over all of it. */
function placesIn(box: HTMLElement): Map<string, number> {
  const { top, bottom } = box.getBoundingClientRect()
  const places = new Map<string, number>()
  let above: [string, number] | undefined
  for (const line of box.querySelectorAll<HTMLElement>('[data-key]')) {
    const at = lineTop(line)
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
    const { box, isAtEnd, lookUp } = this.props
    lookUp()
    return box.current && !isAtEnd.current ? placesIn(box.current) : null
  }

  override componentDidUpdate(_props: KeepsPlaceProps, _state: unknown, places: Map<string, number> | null) {
    this.#keep(places)
    this.props.lookDown()
  }

  #keep(places: Map<string, number> | null) {
    const at = this.props.box.current
    if (!at || !places) return
    const now = new Map([...at.querySelectorAll<HTMLElement>('[data-key]')].map((line) => [line.dataset['key'] ?? '', line]))
    for (const [key, before] of places) {
      const line = now.get(key)
      if (!line) continue
      at.scrollTop += lineTop(line) - before
      return
    }
  }

  override render() {
    return null
  }
}
